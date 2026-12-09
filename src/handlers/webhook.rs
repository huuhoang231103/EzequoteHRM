use axum::{
    extract::State,
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use chrono::{DateTime, FixedOffset, NaiveDateTime};
use md5::{Digest, Md5};
use tracing::{error, info, warn};

use crate::db;
use crate::models::hanet::{HanetWebhookPayload, HanetWebhookResponse};
use crate::services::sync::sync_attendance_range;
use crate::state::{AppState, RealtimeEvent};

fn verify_hanet_hash(secret: &str, id: &str, incoming_hash: Option<&str>) -> bool {
    let Some(hash) = incoming_hash else {
        return false;
    };
    let mut hasher = Md5::new();
    hasher.update(format!("{secret}{id}").as_bytes());
    let expected = hex::encode(hasher.finalize());
    expected.eq_ignore_ascii_case(hash.trim())
}

fn parse_checkin_datetime(date_str: Option<&str>, time_ms: Option<i64>) -> Option<NaiveDateTime> {
    if let Some(s) = date_str.map(str::trim).filter(|s| !s.is_empty()) {
        if let Ok(dt) = NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S") {
            return Some(dt);
        }
        if let Ok(dt) = NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M:%S") {
            return Some(dt);
        }
    }
    if let Some(ms) = time_ms {
        if let Some(utc_dt) = DateTime::from_timestamp_millis(ms) {
            let vn_tz = FixedOffset::east_opt(7 * 3600)?;
            return Some(utc_dt.with_timezone(&vn_tz).naive_local());
        }
    }
    None
}

pub async fn handle_hanet_webhook(
    State(state): State<AppState>,
    body: String,
) -> impl IntoResponse {
    let payload: HanetWebhookPayload = match serde_json::from_str(&body) {
        Ok(p) => p,
        Err(err) => {
            warn!(?err, "Invalid Hanet webhook JSON payload");
            return (
                StatusCode::BAD_REQUEST,
                Json(HanetWebhookResponse {
                    code: -1,
                    message: format!("Invalid JSON: {err}"),
                }),
            );
        }
    };

    if let Some(secret) = state.config.hanet_client_secret.as_deref() {
        if !verify_hanet_hash(secret, &payload.id, payload.hash.as_deref()) {
            warn!(id = %payload.id, data_type = %payload.data_type, "Hanet webhook hash mismatch");
            return (
                StatusCode::UNAUTHORIZED,
                Json(HanetWebhookResponse {
                    code: -1,
                    message: "Invalid hash signature".to_string(),
                }),
            );
        }
    }

    match payload.data_type.as_str() {
        "log" => {
            let Some(checkin_dt) = parse_checkin_datetime(payload.date.as_deref(), payload.time) else {
                warn!(id = %payload.id, "CheckinData missing valid date/time");
                return (
                    StatusCode::BAD_REQUEST,
                    Json(HanetWebhookResponse {
                        code: -1,
                        message: "Missing valid date or time".to_string(),
                    }),
                );
            };

            let mut resolved_ma_nv = payload.normalized_alias_id();
            if resolved_ma_nv.is_none() {
                if let Some(pid) = payload.person_id.as_deref() {
                    match db::find_ma_nv_by_person_id(&state.chamcong_pool, pid).await {
                        Ok(found) => resolved_ma_nv = found,
                        Err(err) => warn!(?err, person_id = pid, "Failed to lookup MaNV from tblCameraPerson"),
                    }
                }
            }

            match db::insert_checkin_log(&state.chamcong_pool, &payload, checkin_dt).await {
                Ok(inserted) => {
                    info!(
                        log_id = %payload.id,
                        ma_nv = ?resolved_ma_nv,
                        checkin = %checkin_dt,
                        inserted,
                        "Processed Hanet CheckinData"
                    );

                    if inserted {
                        if let Some(ma_nv) = resolved_ma_nv {
                            let work_date = checkin_dt.date();
                            let state_clone = state.clone();
                            tokio::spawn(async move {
                                match sync_attendance_range(
                                    &state_clone.chamcong_pool,
                                    &state_clone.hrm_pool,
                                    &state_clone.config.schedule,
                                    work_date,
                                    work_date,
                                    Some(&ma_nv),
                                )
                                .await
                                {
                                    Ok(_) => {
                                        let receivers = state_clone
                                            .events_tx
                                            .send(RealtimeEvent {
                                                kind: "attendance_updated".to_string(),
                                                work_date: work_date.to_string(),
                                                ma_nv: Some(ma_nv.clone()),
                                            })
                                            .unwrap_or(0);
                                        info!(%ma_nv, %work_date, receivers, "Broadcasted attendance_updated SSE event");
                                    }
                                    Err(err) => {
                                        error!(?err, %ma_nv, %work_date, "Incremental attendance sync failed");
                                    }
                                }
                            });
                        }
                    }
                }
                Err(err) => {
                    error!(?err, log_id = %payload.id, "Failed to insert CheckinData");
                    return (
                        StatusCode::INTERNAL_SERVER_ERROR,
                        Json(HanetWebhookResponse {
                            code: -1,
                            message: "Database error".to_string(),
                        }),
                    );
                }
            }
        }
        "person" => {
            if let Err(err) = db::upsert_camera_person(&state.chamcong_pool, &payload).await {
                error!(?err, id = %payload.id, "Failed to upsert tblCameraPerson");
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(HanetWebhookResponse {
                        code: -1,
                        message: "Database error".to_string(),
                    }),
                );
            }
            info!(person_id = ?payload.person_id, alias_id = ?payload.alias_id, "Upserted Hanet Face Data");
        }
        "device" => {
            info!(
                device_id = ?payload.device_id,
                device_name = ?payload.device_name,
                place_id = ?payload.place_id,
                action_type = ?payload.action_type,
                "Received Hanet Device Data webhook"
            );
        }
        "place" => {
            info!(
                place_id = ?payload.place_id,
                place_name = ?payload.place_name,
                action_type = ?payload.action_type,
                "Received Hanet Place Data webhook"
            );
        }
        other => {
            warn!(data_type = other, id = %payload.id, "Ignored unknown Hanet webhook data_type");
        }
    }

    (
        StatusCode::OK,
        Json(HanetWebhookResponse {
            code: 0,
            message: "ok".to_string(),
        }),
    )
}
