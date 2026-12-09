use axum::{
    extract::{Path, Query, State},
    http::{header, StatusCode},
    response::IntoResponse,
    Json,
};
use chrono::Datelike;
use serde::Deserialize;
use std::path::PathBuf;

use crate::db_hrm_extras;
use crate::handlers::auth::AuthUser;
use crate::models::hrm_extras::*;
use crate::state::AppState;

fn err_resp(code: StatusCode, msg: impl Into<String>) -> (StatusCode, Json<serde_json::Value>) {
    (code, Json(serde_json::json!({ "error": msg.into() })))
}

fn ok_json<T: serde::Serialize>(val: T) -> (StatusCode, Json<serde_json::Value>) {
    (StatusCode::OK, Json(serde_json::json!(val)))
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let clean: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if clean.len() % 4 != 0 {
        return Err("Invalid base64 length".into());
    }
    let val = |c: u8| -> Result<u8, String> {
        match c {
            b'A'..=b'Z' => Ok(c - b'A'),
            b'a'..=b'z' => Ok(c - b'a' + 26),
            b'0'..=b'9' => Ok(c - b'0' + 52),
            b'+' => Ok(62),
            b'/' => Ok(63),
            _ => Err("Invalid base64 character".into()),
        }
    };
    let mut out = Vec::with_capacity((clean.len() / 4) * 3);
    for chunk in clean.chunks_exact(4) {
        let a = val(chunk[0])?;
        let b = val(chunk[1])?;
        out.push((a << 2) | (b >> 4));
        if chunk[2] != b'=' {
            let c = val(chunk[2])?;
            out.push((b << 4) | (c >> 2));
            if chunk[3] != b'=' {
                let d = val(chunk[3])?;
                out.push((c << 6) | d);
            }
        }
    }
    Ok(out)
}

// ==================== NOTIFICATIONS ====================

pub async fn get_notifications(
    _auth: AuthUser,
    State(state): State<AppState>,
) -> impl IntoResponse {
    match db_hrm_extras::get_notifications_summary(&state.chamcong_pool).await {
        Ok(summary) => ok_json(summary),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

// ==================== LEAVE BALANCES ====================

#[derive(Debug, Deserialize)]
pub struct BalanceQuery {
    pub year: Option<i32>,
    pub ma_nv: Option<String>,
}

pub async fn list_leave_balances(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(q): Query<BalanceQuery>,
) -> impl IntoResponse {
    let year = q.year.unwrap_or_else(|| chrono::Utc::now().year());
    let ma_filter = if auth.is_admin_or_hr() || auth.is_leader() {
        q.ma_nv.as_deref().map(str::trim).filter(|s| !s.is_empty())
    } else {
        auth.claims.ma_nv.as_deref().map(str::trim).filter(|s| !s.is_empty())
    };
    match db_hrm_extras::list_leave_balances(&state.chamcong_pool, year, ma_filter).await {
        Ok(rows) => ok_json(rows),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

pub async fn upsert_leave_balance(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<UpsertLeaveBalanceRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return err_resp(StatusCode::FORBIDDEN, "Chỉ Admin hoặc HR mới có quyền cập nhật quỹ phép");
    }
    if req.ma_nv.trim().is_empty() {
        return err_resp(StatusCode::BAD_REQUEST, "Thiếu mã nhân viên");
    }
    match db_hrm_extras::upsert_leave_balance(&state.chamcong_pool, &req).await {
        Ok(()) => {
            let _ = db_hrm_extras::insert_audit_log(
                &state.chamcong_pool,
                auth.claims.ma_nv.as_deref(),
                Some(&auth.claims.full_name),
                "UPDATE",
                "LeaveBalance",
                Some(req.ma_nv.trim()),
                &format!("Cập nhật quỹ phép năm {} ({} ngày)", req.year, req.entitled_days),
            )
            .await;
            ok_json(serde_json::json!({ "ok": true }))
        }
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

// ==================== ATTACHMENTS ====================

#[derive(Debug, Deserialize)]
pub struct AttachmentQuery {
    pub entity_type: Option<String>,
    pub entity_id: Option<String>,
}

pub async fn list_attachments(
    _auth: AuthUser,
    State(state): State<AppState>,
    Query(q): Query<AttachmentQuery>,
) -> impl IntoResponse {
    let et = q.entity_type.as_deref().map(str::trim).filter(|s| !s.is_empty());
    let eid = q.entity_id.as_deref().map(str::trim).filter(|s| !s.is_empty());
    match db_hrm_extras::list_attachments(&state.chamcong_pool, et, eid).await {
        Ok(rows) => ok_json(rows),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

pub async fn upload_attachment(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<UploadAttachmentRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return err_resp(StatusCode::FORBIDDEN, "Chỉ Admin hoặc HR mới có quyền tải tài liệu lên");
    }
    if req.file_name.trim().is_empty() || req.entity_id.trim().is_empty() {
        return err_resp(StatusCode::BAD_REQUEST, "Thiếu tên file hoặc đối tượng đính kèm");
    }

    let raw_b64 = req
        .content_base64
        .split(',')
        .next_back()
        .unwrap_or(&req.content_base64);
    let bytes = match decode_base64(raw_b64) {
        Ok(b) => b,
        Err(e) => return err_resp(StatusCode::BAD_REQUEST, e),
    };
    if bytes.len() > 10 * 1024 * 1024 {
        return err_resp(StatusCode::BAD_REQUEST, "File vượt quá giới hạn 10MB");
    }

    let upload_dir = PathBuf::from("uploads");
    if let Err(e) = tokio::fs::create_dir_all(&upload_dir).await {
        return err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string());
    }

    let safe_name: String = req
        .file_name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let ts = chrono::Utc::now().timestamp_millis();
    let stored_name = format!("{}_{}", ts, safe_name);
    let stored_path = upload_dir.join(&stored_name);

    if let Err(e) = tokio::fs::write(&stored_path, &bytes).await {
        return err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string());
    }

    let stored_str = stored_path.to_string_lossy().to_string();
    let mime = req.mime_type.as_deref().unwrap_or("application/octet-stream");

    match db_hrm_extras::insert_attachment(
        &state.chamcong_pool,
        req.entity_type.trim(),
        req.entity_id.trim(),
        req.file_name.trim(),
        &stored_str,
        mime,
        bytes.len() as i64,
        Some(&auth.claims.full_name),
    )
    .await
    {
        Ok(()) => {
            let _ = db_hrm_extras::insert_audit_log(
                &state.chamcong_pool,
                auth.claims.ma_nv.as_deref(),
                Some(&auth.claims.full_name),
                "CREATE",
                "Attachment",
                Some(req.entity_id.trim()),
                &format!("Tải lên tài liệu {} ({})", req.file_name.trim(), req.entity_type.trim()),
            )
            .await;
            ok_json(serde_json::json!({ "ok": true }))
        }
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

pub async fn download_attachment(
    _auth: AuthUser,
    Path(id): Path<i32>,
    State(state): State<AppState>,
) -> impl IntoResponse {
    let meta = match db_hrm_extras::get_attachment_file(&state.chamcong_pool, id).await {
        Ok(Some(m)) => m,
        Ok(None) => return (StatusCode::NOT_FOUND, "File not found").into_response(),
        Err(e) => return (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    };
    match tokio::fs::read(&meta.1).await {
        Ok(bytes) => (
            StatusCode::OK,
            [
                (header::CONTENT_TYPE, meta.2),
                (
                    header::CONTENT_DISPOSITION,
                    format!("attachment; filename=\"{}\"", meta.0),
                ),
            ],
            bytes,
        )
            .into_response(),
        Err(_) => (StatusCode::NOT_FOUND, "Stored file missing on disk").into_response(),
    }
}

pub async fn delete_attachment(
    auth: AuthUser,
    Path(id): Path<i32>,
    State(state): State<AppState>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return err_resp(StatusCode::FORBIDDEN, "Chỉ Admin hoặc HR mới có quyền xóa tài liệu");
    }
    match db_hrm_extras::delete_attachment(&state.chamcong_pool, id).await {
        Ok(Some(path)) => {
            let _ = tokio::fs::remove_file(path).await;
            ok_json(serde_json::json!({ "ok": true }))
        }
        Ok(None) => ok_json(serde_json::json!({ "ok": true })),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

// ==================== AUDIT LOGS ====================

#[derive(Debug, Deserialize)]
pub struct AuditQuery {
    pub entity_type: Option<String>,
    pub limit: Option<i32>,
}

pub async fn list_audit_logs(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(q): Query<AuditQuery>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() && !auth.is_leader() {
        return err_resp(StatusCode::FORBIDDEN, "Chỉ Quản lý / HR / Admin mới xem được nhật ký biến động");
    }
    let et = q.entity_type.as_deref().map(str::trim).filter(|s| !s.is_empty());
    match db_hrm_extras::list_audit_logs(&state.chamcong_pool, et, q.limit.unwrap_or(100)).await {
        Ok(rows) => ok_json(rows),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

pub async fn create_audit_log(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<CreateAuditLogRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return err_resp(StatusCode::FORBIDDEN, "Chỉ Admin hoặc HR mới ghi được biến động nhân sự");
    }
    if req.summary.trim().is_empty() {
        return err_resp(StatusCode::BAD_REQUEST, "Thiếu nội dung biến động");
    }
    match db_hrm_extras::insert_audit_log(
        &state.chamcong_pool,
        auth.claims.ma_nv.as_deref(),
        Some(&auth.claims.full_name),
        req.action.trim(),
        req.entity_type.trim(),
        req.entity_id.as_deref(),
        req.summary.trim(),
    )
    .await
    {
        Ok(()) => ok_json(serde_json::json!({ "ok": true })),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

