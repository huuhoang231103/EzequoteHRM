use std::collections::HashSet;

use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderValue, StatusCode},
    response::IntoResponse,
    Json,
};
use chrono::{Datelike, FixedOffset, Utc};
use serde::Deserialize;
use tracing::error;

use crate::db;
use crate::handlers::auth::AuthUser;
use crate::state::AppState;

#[derive(serde::Serialize)]
struct ErrorResponse {
    error: String,
}

#[derive(Debug, Deserialize)]
pub struct AvatarQuery {
    pub token: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct HolidayYearQuery {
    pub year: Option<i32>,
}

/// GET /api/hrm/holidays?year=2026
pub async fn list_holidays(
    _auth: AuthUser,
    State(state): State<AppState>,
    Query(query): Query<HolidayYearQuery>,
) -> impl IntoResponse {
    let (def_y, _) = default_vn_year_month();
    let year = query.year.unwrap_or(def_y);
    match db::fetch_holidays(&state.chamcong_pool, &state.hrm_pool, year).await {
        Ok(rows) => (StatusCode::OK, Json(serde_json::json!(rows))),
        Err(err) => {
            error!(?err, year, "Failed to query holidays");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse {
                    error: format!("Query failed: {err}"),
                })),
            )
        }
    }
}

/// POST /api/hrm/holidays (Admin/HR only)
pub async fn upsert_holiday_handler(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<crate::models::hrm::UpsertHolidayRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!(ErrorResponse {
                error: "Chỉ Admin hoặc HR mới có quyền cập nhật ngày lễ".to_string(),
            })),
        );
    }
    let name = req.name.trim();
    if name.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!(ErrorResponse {
                error: "Tên ngày lễ không được để trống".to_string(),
            })),
        );
    }

    match db::upsert_holiday(
        &state.chamcong_pool,
        req.holiday_date,
        name,
        req.is_paid.unwrap_or(true),
        req.note.as_deref(),
        auth.claims.ma_nv.as_deref(),
    )
    .await
    {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))),
        Err(err) => {
            error!(?err, "Failed to save holiday");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse {
                    error: format!("Không lưu được ngày lễ: {err}"),
                })),
            )
        }
    }
}

/// DELETE /api/hrm/holidays/{id} (Admin/HR only)
pub async fn delete_holiday_handler(
    auth: AuthUser,
    Path(id): Path<i32>,
    State(state): State<AppState>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!(ErrorResponse {
                error: "Chỉ Admin hoặc HR mới có quyền xóa ngày lễ".to_string(),
            })),
        );
    }
    if id <= 0 {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!(ErrorResponse {
                error: "Không thể xóa ngày lễ đồng bộ chỉ đọc từ HR".to_string(),
            })),
        );
    }
    match db::delete_holiday(&state.chamcong_pool, id).await {
        Ok(_) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))),
        Err(err) => {
            error!(?err, id, "Failed to delete holiday");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse {
                    error: format!("Không xóa được ngày lễ: {err}"),
                })),
            )
        }
    }
}

fn detect_image_mime(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        "image/png"
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        "image/webp"
    } else if bytes.starts_with(b"GIF8") {
        "image/gif"
    } else {
        "image/jpeg"
    }
}

/// GET /api/hrm/avatar/{ma_nv}?token=... (read-only)
pub async fn get_employee_avatar(
    Path(ma_nv): Path<String>,
    Query(query): Query<AvatarQuery>,
    State(state): State<AppState>,
) -> impl IntoResponse {
    let Some(token) = query.token.as_deref().map(str::trim).filter(|s| !s.is_empty()) else {
        return StatusCode::UNAUTHORIZED.into_response();
    };
    if crate::auth::verify_jwt(token, &state.config.jwt_secret).is_err() {
        return StatusCode::UNAUTHORIZED.into_response();
    }

    match db::fetch_employee_avatar(&state.hrm_pool, &state.chamcong_pool, ma_nv.trim()).await {
        Ok(Some(db::EmployeeAvatar::Bytes(bytes))) => {
            let mime = detect_image_mime(&bytes);
            (
                StatusCode::OK,
                [
                    (header::CONTENT_TYPE, HeaderValue::from_static(mime)),
                    (
                        header::CACHE_CONTROL,
                        HeaderValue::from_static("private, max-age=3600"),
                    ),
                ],
                bytes,
            )
                .into_response()
        }
        Ok(Some(db::EmployeeAvatar::RedirectUrl(url))) => {
            if let Ok(val) = HeaderValue::from_str(&url) {
                (
                    StatusCode::TEMPORARY_REDIRECT,
                    [(header::LOCATION, val)],
                )
                    .into_response()
            } else {
                StatusCode::NOT_FOUND.into_response()
            }
        }
        Ok(None) => StatusCode::NOT_FOUND.into_response(),
        Err(err) => {
            error!(?err, ma_nv = %ma_nv, "Failed to load employee avatar");
            StatusCode::NOT_FOUND.into_response()
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct EmployeeQuery {
    pub ma_nv: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct MonthYearQuery {
    pub year: Option<i32>,
    pub month: Option<i32>,
    pub ma_nv: Option<String>,
}

enum Scope {
    All(Option<String>),
    Team(HashSet<String>),
    Empty,
}

async fn resolve_hrm_scope(
    auth: &AuthUser,
    state: &AppState,
    requested_ma_nv: Option<&str>,
) -> Result<Scope, String> {
    let req_ma = requested_ma_nv
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);

    if auth.is_admin_or_hr() {
        return Ok(Scope::All(req_ma));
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

        let mut allowed: HashSet<String> =
            team_list.into_iter().map(|s| s.to_uppercase()).collect();
        if let Some(ref target) = req_ma {
            let up = target.to_uppercase();
            if allowed.contains(&up) {
                allowed.clear();
                allowed.insert(up);
            } else {
                return Ok(Scope::Empty);
            }
        }
        return if allowed.is_empty() {
            Ok(Scope::Empty)
        } else {
            Ok(Scope::Team(allowed))
        };
    }

    let Some(own) = auth
        .claims
        .ma_nv
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return Ok(Scope::Empty);
    };

    if let Some(ref target) = req_ma {
        if !target.eq_ignore_ascii_case(own) {
            return Ok(Scope::Empty);
        }
    }

    Ok(Scope::All(Some(own.to_string())))
}

fn default_vn_year_month() -> (i32, i32) {
    let vn_tz = FixedOffset::east_opt(7 * 3600).unwrap();
    let today = Utc::now().with_timezone(&vn_tz).date_naive();
    (today.year(), today.month() as i32)
}

/// GET /api/hrm/employees (read-only)
pub async fn list_hrm_employees(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(query): Query<EmployeeQuery>,
) -> impl IntoResponse {
    let scope = match resolve_hrm_scope(&auth, &state, query.ma_nv.as_deref()).await {
        Ok(s) => s,
        Err(msg) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse { error: msg })),
            )
        }
    };

    match scope {
        Scope::Empty => (StatusCode::OK, Json(serde_json::json!([]))),
        Scope::All(ma_filter) => match db::fetch_hrm_employees(&state.hrm_pool, ma_filter.as_deref()).await {
            Ok(rows) => (StatusCode::OK, Json(serde_json::json!(rows))),
            Err(err) => {
                error!(?err, "Failed to query HRM employees");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(serde_json::json!(ErrorResponse {
                        error: format!("Query failed: {err}"),
                    })),
                )
            }
        },
        Scope::Team(allowed) => match db::fetch_hrm_employees(&state.hrm_pool, None).await {
            Ok(rows) => {
                let filtered: Vec<_> = rows
                    .into_iter()
                    .filter(|r| allowed.contains(&r.ma_nv.to_uppercase()))
                    .collect();
                (StatusCode::OK, Json(serde_json::json!(filtered)))
            }
            Err(err) => {
                error!(?err, "Failed to query HRM team employees");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(serde_json::json!(ErrorResponse {
                        error: format!("Query failed: {err}"),
                    })),
                )
            }
        },
    }
}

/// GET /api/hrm/employees/{ma_nv} (read-only)
pub async fn get_hrm_employee_detail(
    auth: AuthUser,
    Path(ma_nv): Path<String>,
    State(state): State<AppState>,
) -> impl IntoResponse {
    let target = ma_nv.trim().to_string();
    let scope = match resolve_hrm_scope(&auth, &state, Some(&target)).await {
        Ok(s) => s,
        Err(msg) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse { error: msg })),
            )
        }
    };

    if matches!(scope, Scope::Empty) {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!(ErrorResponse {
                error: "You do not have permission to view this employee".to_string(),
            })),
        );
    }

    match db::fetch_hrm_employee_detail(&state.hrm_pool, &target).await {
        Ok(Some(mut detail)) => {
            if let Ok(Some(ov)) = db::fetch_profile_override(&state.chamcong_pool, &target).await {
                if ov.ten_eng.is_some() {
                    detail.employee.ten_eng = ov.ten_eng;
                }
                if let Some(dob_str) = ov.birth_date {
                    if let Ok(d) = chrono::NaiveDate::parse_from_str(&dob_str, "%Y-%m-%d") {
                        detail.employee.birth_date = Some(d);
                    }
                }
                if ov.gender.is_some() {
                    detail.employee.gender = ov.gender;
                }
                if ov.hometown.is_some() {
                    detail.employee.hometown = ov.hometown;
                }
                if ov.id_card.is_some() {
                    detail.employee.id_card = ov.id_card;
                }
                if ov.email.is_some() {
                    detail.employee.ezequote_email = ov.email.clone();
                    detail.employee.email = ov.email;
                }
                if ov.phone.is_some() {
                    detail.employee.phone = ov.phone;
                }
                if ov.bank_account.is_some() {
                    detail.employee.bank_account = ov.bank_account;
                }
                if ov.tax_code.is_some() {
                    detail.employee.tax_code = ov.tax_code;
                }
                if ov.social_insurance_code.is_some() {
                    detail.employee.social_insurance_code = ov.social_insurance_code;
                }
            }
            (StatusCode::OK, Json(serde_json::json!(detail)))
        }
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!(ErrorResponse {
                error: "Employee not found".to_string(),
            })),
        ),
        Err(err) => {
            error!(?err, ma_nv = %target, "Failed to query HRM employee detail");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse {
                    error: format!("Query failed: {err}"),
                })),
            )
        }
    }
}

/// GET /api/hrm/monthly (read-only)
pub async fn get_hrm_monthly(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(query): Query<MonthYearQuery>,
) -> impl IntoResponse {
    let (def_y, def_m) = default_vn_year_month();
    let year = query.year.unwrap_or(def_y);
    let month = query.month.unwrap_or(def_m).clamp(1, 12);

    let scope = match resolve_hrm_scope(&auth, &state, query.ma_nv.as_deref()).await {
        Ok(s) => s,
        Err(msg) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse { error: msg })),
            )
        }
    };

    match scope {
        Scope::Empty => (
            StatusCode::OK,
            Json(serde_json::json!({
                "meta": {
                    "month": month,
                    "year": year,
                    "standard_work_days": null,
                    "is_closed": null,
                    "created_at": null,
                    "created_by": null
                },
                "records": []
            })),
        ),
        Scope::All(ma_filter) => {
            match db::fetch_hrm_monthly(&state.hrm_pool, year, month, ma_filter.as_deref()).await {
                Ok(res) => (StatusCode::OK, Json(serde_json::json!(res))),
                Err(err) => {
                    error!(?err, year, month, "Failed to query HRM monthly summary");
                    (
                        StatusCode::INTERNAL_SERVER_ERROR,
                        Json(serde_json::json!(ErrorResponse {
                            error: format!("Query failed: {err}"),
                        })),
                    )
                }
            }
        }
        Scope::Team(allowed) => {
            match db::fetch_hrm_monthly(&state.hrm_pool, year, month, None).await {
                Ok(mut res) => {
                    res.records
                        .retain(|r| allowed.contains(&r.ma_nv.to_uppercase()));
                    (StatusCode::OK, Json(serde_json::json!(res)))
                }
                Err(err) => {
                    error!(?err, year, month, "Failed to query HRM team monthly summary");
                    (
                        StatusCode::INTERNAL_SERVER_ERROR,
                        Json(serde_json::json!(ErrorResponse {
                            error: format!("Query failed: {err}"),
                        })),
                    )
                }
            }
        }
    }
}

/// GET /api/hrm/overtime (read-only)
pub async fn get_hrm_overtime(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(query): Query<MonthYearQuery>,
) -> impl IntoResponse {
    let (def_y, def_m) = default_vn_year_month();
    let year = query.year.unwrap_or(def_y);
    let month = query.month.unwrap_or(def_m).clamp(1, 12);

    let scope = match resolve_hrm_scope(&auth, &state, query.ma_nv.as_deref()).await {
        Ok(s) => s,
        Err(msg) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse { error: msg })),
            )
        }
    };

    match scope {
        Scope::Empty => (StatusCode::OK, Json(serde_json::json!([]))),
        Scope::All(ma_filter) => {
            match db::fetch_hrm_overtime(&state.hrm_pool, year, month, ma_filter.as_deref()).await {
                Ok(rows) => (StatusCode::OK, Json(serde_json::json!(rows))),
                Err(err) => {
                    error!(?err, year, month, "Failed to query HRM overtime");
                    (
                        StatusCode::INTERNAL_SERVER_ERROR,
                        Json(serde_json::json!(ErrorResponse {
                            error: format!("Query failed: {err}"),
                        })),
                    )
                }
            }
        }
        Scope::Team(allowed) => {
            match db::fetch_hrm_overtime(&state.hrm_pool, year, month, None).await {
                Ok(rows) => {
                    let filtered: Vec<_> = rows
                        .into_iter()
                        .filter(|r| allowed.contains(&r.ma_nv.to_uppercase()))
                        .collect();
                    (StatusCode::OK, Json(serde_json::json!(filtered)))
                }
                Err(err) => {
                    error!(?err, year, month, "Failed to query HRM team overtime");
                    (
                        StatusCode::INTERNAL_SERVER_ERROR,
                        Json(serde_json::json!(ErrorResponse {
                            error: format!("Query failed: {err}"),
                        })),
                    )
                }
            }
        }
    }
}

/// GET /api/hrm/timesheet (read-only)
pub async fn get_hrm_timesheet(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(query): Query<MonthYearQuery>,
) -> impl IntoResponse {
    let (def_y, def_m) = default_vn_year_month();
    let year = query.year.unwrap_or(def_y);
    let month = query.month.unwrap_or(def_m).clamp(1, 12);

    let scope = match resolve_hrm_scope(&auth, &state, query.ma_nv.as_deref()).await {
        Ok(s) => s,
        Err(msg) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(ErrorResponse { error: msg })),
            )
        }
    };

    match scope {
        Scope::Empty => (
            StatusCode::OK,
            Json(serde_json::json!({
                "month": month,
                "year": year,
                "standard_work_days": null,
                "is_closed": null,
                "rows": []
            })),
        ),
        Scope::All(ma_filter) => {
            match db::fetch_hrm_timesheet(
                &state.chamcong_pool,
                &state.hrm_pool,
                year,
                month,
                ma_filter.as_deref(),
            )
            .await
            {
                Ok(res) => (StatusCode::OK, Json(serde_json::json!(res))),
                Err(err) => {
                    error!(?err, year, month, "Failed to query HRM timesheet");
                    (
                        StatusCode::INTERNAL_SERVER_ERROR,
                        Json(serde_json::json!(ErrorResponse {
                            error: format!("Query failed: {err}"),
                        })),
                    )
                }
            }
        }
        Scope::Team(allowed) => {
            match db::fetch_hrm_timesheet(&state.chamcong_pool, &state.hrm_pool, year, month, None)
                .await
            {
                Ok(mut res) => {
                    res.rows
                        .retain(|r| allowed.contains(&r.ma_nv.to_uppercase()));
                    (StatusCode::OK, Json(serde_json::json!(res)))
                }
                Err(err) => {
                    error!(?err, year, month, "Failed to query HRM team timesheet");
                    (
                        StatusCode::INTERNAL_SERVER_ERROR,
                        Json(serde_json::json!(ErrorResponse {
                            error: format!("Query failed: {err}"),
                        })),
                    )
                }
            }
        }
    }
}
