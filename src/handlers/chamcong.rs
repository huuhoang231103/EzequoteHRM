use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use chrono::{Duration, FixedOffset, Utc};
use serde::Serialize;
use std::collections::HashSet;
use tracing::error;

use crate::db;
use crate::handlers::auth::AuthUser;
use crate::models::attendance::{ChamCongQuery, SyncRequest};
use crate::services::sync::sync_attendance_range;
use crate::state::AppState;

fn today_vn() -> chrono::NaiveDate {
    let vn_tz = FixedOffset::east_opt(7 * 3600).unwrap();
    Utc::now().with_timezone(&vn_tz).date_naive()
}

#[derive(Serialize)]
struct ErrorResponse {
    error: String,
}

#[derive(Serialize)]
pub struct HealthResponse {
    status: &'static str,
    chamcong_db: &'static str,
    hrm_db: &'static str,
}

pub async fn health_check(State(state): State<AppState>) -> impl IntoResponse {
    let chamcong_ok = match state.chamcong_pool.get().await {
        Ok(mut conn) => conn.simple_query("SELECT 1").await.is_ok(),
        Err(_) => false,
    };
    let hrm_ok = match state.hrm_pool.get().await {
        Ok(mut conn) => conn.simple_query("SELECT 1").await.is_ok(),
        Err(_) => false,
    };

    let status_code = if chamcong_ok {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };

    (
        status_code,
        Json(HealthResponse {
            status: if chamcong_ok && hrm_ok { "ok" } else { "degraded" },
            chamcong_db: if chamcong_ok { "up" } else { "down" },
            hrm_db: if hrm_ok { "up" } else { "down" },
        }),
    )
}

pub async fn trigger_sync(
    auth: AuthUser,
    State(state): State<AppState>,
    payload: Option<Json<SyncRequest>>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!(ErrorResponse {
                error: "Chỉ Admin hoặc HR mới có quyền đồng bộ dữ liệu".to_string(),
            })),
        );
    }

    let today = today_vn();
    let req = payload.map(|p| p.0).unwrap_or(SyncRequest {
        from_date: None,
        to_date: None,
        ma_nv: None,
    });

    let to_date = req.to_date.unwrap_or(today);
    let from_date = req
        .from_date
        .unwrap_or_else(|| to_date - Duration::days(state.config.sync_lookback_days.max(0)));

    if from_date > to_date {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!(ErrorResponse {
                error: "from_date must be <= to_date".to_string(),
            })),
        );
    }

    let ma_nv_filter = req
        .ma_nv
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    match sync_attendance_range(
        &state.chamcong_pool,
        &state.hrm_pool,
        &state.config.schedule,
        from_date,
        to_date,
        ma_nv_filter,
    )
    .await
    {
        Ok(res) => {
            if res.upserted_rows > 0 {
                let _ = state.events_tx.send(crate::state::RealtimeEvent {
                    kind: "attendance_updated".to_string(),
                    work_date: to_date.to_string(),
                    ma_nv: ma_nv_filter.map(ToString::to_string),
                });
            }
            (StatusCode::OK, Json(serde_json::json!(res)))
        }
        Err(err) => {
            error!(?err, "Manual attendance sync failed");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse {
                    error: format!("Sync failed: {err}"),
                })),
            )
        }
    }
}

enum ResolvedScope {
    All(Option<String>),
    Team(HashSet<String>),
    Empty,
}

async fn resolve_scope(
    auth: &AuthUser,
    state: &AppState,
    requested_ma_nv: Option<&str>,
) -> Result<ResolvedScope, String> {
    let req_ma = requested_ma_nv
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);

    if auth.is_admin_or_hr() {
        return Ok(ResolvedScope::All(req_ma));
    }

    if auth.is_leader() {
        let team_list = db::fetch_team_ma_nvs(
            &state.hrm_pool,
            auth.claims.ma_nv.as_deref(),
            auth.claims.group_code.as_deref(),
            auth.claims.department_code.as_deref(),
        )
        .await
        .map_err(|e| format!("Failed to resolve team members: {e}"))?;

        let mut allowed: HashSet<String> = team_list.into_iter().map(|s| s.to_uppercase()).collect();
        if let Some(ref target) = req_ma {
            let up = target.to_uppercase();
            if allowed.contains(&up) {
                allowed.clear();
                allowed.insert(up);
            } else {
                return Ok(ResolvedScope::Empty);
            }
        }
        return if allowed.is_empty() {
            Ok(ResolvedScope::Empty)
        } else {
            Ok(ResolvedScope::Team(allowed))
        };
    }

    // Employee: only own MaNV
    match auth.claims.ma_nv.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(own) => Ok(ResolvedScope::All(Some(own.to_string()))),
        None => Ok(ResolvedScope::Empty),
    }
}

pub async fn get_cham_cong(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(query): Query<ChamCongQuery>,
) -> impl IntoResponse {
    let scope = match resolve_scope(&auth, &state, query.ma_nv.as_deref()).await {
        Ok(s) => s,
        Err(msg) => {
            error!(%msg, "Scope resolution failed");
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse { error: msg })),
            );
        }
    };

    let (ma_nv_sql, team_set) = match scope {
        ResolvedScope::Empty => return (StatusCode::OK, Json(serde_json::json!({ "data": [] }))),
        ResolvedScope::All(f) => (f, None),
        ResolvedScope::Team(set) => (None, Some(set)),
    };

    match db::list_cham_cong(
        &state.chamcong_pool,
        query.from_date,
        query.to_date,
        ma_nv_sql.as_deref(),
    )
    .await
    {
        Ok(mut rows) => {
            if let Some(ref allowed) = team_set {
                rows.retain(|r| allowed.contains(&r.ma_nv.to_uppercase()));
            }

            // Read approved tblFormFill directly in memory for days without camera rows
            // so tblChamCong never gets polluted with form-only rows.
            if let (Some(f_date), Some(t_date)) = (query.from_date, query.to_date) {
                if let Ok(forms) = db::fetch_approved_forms(
                    &state.hrm_pool,
                    Some(f_date),
                    Some(t_date),
                    ma_nv_sql.as_deref(),
                )
                .await
                {
                    let existing_keys: HashSet<(String, chrono::NaiveDate)> = rows
                        .iter()
                        .map(|r| (r.ma_nv.to_uppercase(), r.work_date))
                        .collect();

                    let mut form_map: std::collections::BTreeMap<
                        (String, chrono::NaiveDate),
                        Vec<&crate::models::attendance::FormFillRecord>,
                    > = std::collections::BTreeMap::new();

                    for form in &forms {
                        if let Some(ref allowed) = team_set {
                            if !allowed.contains(&form.ma_nv.to_uppercase()) {
                                continue;
                            }
                        }
                        let start = form.from_date.date().max(f_date);
                        let end = form.to_date.date().min(t_date);
                        let mut cur = start;
                        while cur <= end {
                            let key = (form.ma_nv.to_uppercase(), cur);
                            if !existing_keys.contains(&key) {
                                form_map
                                    .entry((form.ma_nv.clone(), cur))
                                    .or_default()
                                    .push(form);
                            }
                            match cur.succ_opt() {
                                Some(next) => cur = next,
                                None => break,
                            }
                        }
                    }

                    for ((ma_nv, work_date), day_forms) in form_map {
                        let key = (ma_nv.to_uppercase(), work_date);
                        if existing_keys.contains(&key) {
                            continue;
                        }
                        rows.push(crate::services::sync::calculate_daily_attendance(
                            &ma_nv,
                            work_date,
                            None,
                            &day_forms,
                            &state.config.schedule,
                        ));
                    }

                    rows.sort_by(|a, b| {
                        b.work_date
                            .cmp(&a.work_date)
                            .then_with(|| a.ma_nv.cmp(&b.ma_nv))
                    });
                }
            }

            (StatusCode::OK, Json(serde_json::json!({ "data": rows })))
        }
        Err(err) => {
            error!(?err, "Failed to query tblChamCong");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse {
                    error: format!("Query failed: {err}"),
                })),
            )
        }
    }
}

/// Reads approved forms realtime directly from `Ezequotepersonalmanagement.dbo.tblFormFill`.
pub async fn get_forms(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(query): Query<ChamCongQuery>,
) -> impl IntoResponse {
    let scope = match resolve_scope(&auth, &state, query.ma_nv.as_deref()).await {
        Ok(s) => s,
        Err(msg) => {
            error!(%msg, "Scope resolution failed");
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse { error: msg })),
            );
        }
    };

    let (ma_nv_sql, team_set) = match scope {
        ResolvedScope::Empty => return (StatusCode::OK, Json(serde_json::json!({ "data": [] }))),
        ResolvedScope::All(f) => (f, None),
        ResolvedScope::Team(set) => (None, Some(set)),
    };

    match db::fetch_approved_forms(
        &state.hrm_pool,
        query.from_date,
        query.to_date,
        ma_nv_sql.as_deref(),
    )
    .await
    {
        Ok(mut rows) => {
            if let Some(allowed) = team_set {
                let sub_low = auth.claims.sub.trim().to_lowercase();
                let name_low = auth.claims.full_name.trim().to_lowercase();
                let sub_prefix = format!("{sub_low} ");
                rows.retain(|r| {
                    if allowed.contains(&r.ma_nv.to_uppercase()) {
                        return true;
                    }
                    if let Some(app) = r.approver.as_deref().map(str::trim) {
                        let app_low = app.to_lowercase();
                        return app_low == sub_low
                            || app_low == name_low
                            || app_low.starts_with(&sub_prefix);
                    }
                    false
                });
            }
            (StatusCode::OK, Json(serde_json::json!({ "data": rows })))
        }
        Err(err) => {
            error!(?err, "Failed to query tblFormFill realtime");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse {
                    error: format!("Query failed: {err}"),
                })),
            )
        }
    }
}
