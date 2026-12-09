use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::Deserialize;

use crate::db_attendance_suite;
use crate::handlers::auth::AuthUser;
use crate::models::attendance_suite::*;
use crate::state::AppState;

fn err_resp(code: StatusCode, msg: impl Into<String>) -> (StatusCode, Json<serde_json::Value>) {
    (code, Json(serde_json::json!({ "error": msg.into() })))
}

fn ok_json<T: serde::Serialize>(val: T) -> (StatusCode, Json<serde_json::Value>) {
    (StatusCode::OK, Json(serde_json::json!(val)))
}

// ==================== SHIFTS ====================

pub async fn list_shifts(_auth: AuthUser, State(state): State<AppState>) -> impl IntoResponse {
    match db_attendance_suite::list_shifts(&state.chamcong_pool).await {
        Ok(rows) => ok_json(rows),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

pub async fn create_shift(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<CreateShiftRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return err_resp(StatusCode::FORBIDDEN, "Chỉ Admin hoặc HR mới có quyền tạo ca làm việc");
    }
    if req.code.trim().is_empty() || req.name.trim().is_empty() {
        return err_resp(StatusCode::BAD_REQUEST, "Thiếu mã ca hoặc tên ca");
    }
    match db_attendance_suite::create_shift(&state.chamcong_pool, &req).await {
        Ok(()) => ok_json(serde_json::json!({ "ok": true })),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

pub async fn delete_shift(
    auth: AuthUser,
    Path(id): Path<i32>,
    State(state): State<AppState>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return err_resp(StatusCode::FORBIDDEN, "Chỉ Admin hoặc HR mới có quyền xóa ca");
    }
    match db_attendance_suite::delete_shift(&state.chamcong_pool, id).await {
        Ok(()) => ok_json(serde_json::json!({ "ok": true })),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

// ==================== SHIFT ASSIGNMENTS ====================

pub async fn list_shift_assignments(
    _auth: AuthUser,
    State(state): State<AppState>,
) -> impl IntoResponse {
    match db_attendance_suite::list_shift_assignments(&state.chamcong_pool).await {
        Ok(rows) => ok_json(rows),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

pub async fn create_shift_assignment(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<CreateShiftAssignmentRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() && !auth.is_leader() {
        return err_resp(StatusCode::FORBIDDEN, "Chỉ Admin, HR hoặc Leader mới có quyền phân ca");
    }
    if req.target_value.trim().is_empty() || req.from_date.trim().is_empty() || req.to_date.trim().is_empty() {
        return err_resp(StatusCode::BAD_REQUEST, "Thiếu đối tượng phân ca hoặc khoảng ngày");
    }
    match db_attendance_suite::create_shift_assignment(&state.chamcong_pool, &req).await {
        Ok(()) => ok_json(serde_json::json!({ "ok": true })),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

pub async fn delete_shift_assignment(
    auth: AuthUser,
    Path(id): Path<i32>,
    State(state): State<AppState>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() && !auth.is_leader() {
        return err_resp(StatusCode::FORBIDDEN, "Chỉ Admin, HR hoặc Leader mới có quyền xóa phân ca");
    }
    match db_attendance_suite::delete_shift_assignment(&state.chamcong_pool, id).await {
        Ok(()) => ok_json(serde_json::json!({ "ok": true })),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

// ==================== LEAVE REQUESTS ====================

#[derive(Debug, Deserialize)]
pub struct LeaveReqQuery {
    pub ma_nv: Option<String>,
    pub status: Option<String>,
}

pub async fn list_leave_requests(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(q): Query<LeaveReqQuery>,
) -> impl IntoResponse {
    let ma_filter = if auth.is_admin_or_hr() || auth.is_leader() {
        q.ma_nv.as_deref().map(str::trim).filter(|s| !s.is_empty())
    } else {
        match auth.claims.ma_nv.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(own) => Some(own),
            None => return ok_json(Vec::<HrmLeaveRequest>::new()),
        }
    };
    let st_filter = q.status.as_deref().map(str::trim).filter(|s| !s.is_empty());

    match db_attendance_suite::list_leave_requests(&state.chamcong_pool, ma_filter, st_filter).await {
        Ok(rows) => ok_json(rows),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

pub async fn create_leave_request(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<CreateLeaveRequestPayload>,
) -> impl IntoResponse {
    let ma_nv = if auth.is_admin_or_hr() {
        req.ma_nv
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .or_else(|| auth.claims.ma_nv.as_deref())
            .unwrap_or("")
            .to_string()
    } else {
        auth.claims.ma_nv.clone().unwrap_or_default()
    };

    if ma_nv.is_empty() || req.from_date.trim().is_empty() || req.to_date.trim().is_empty() {
        return err_resp(StatusCode::BAD_REQUEST, "Thiếu mã nhân viên hoặc ngày nghỉ/đơn từ");
    }

    let emp_name = req
        .employee_name
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .or(Some(auth.claims.full_name.as_str()));
    let dept = req
        .department
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .or(auth.claims.department.as_deref());

    match db_attendance_suite::create_leave_request(&state.chamcong_pool, &ma_nv, emp_name, dept, &req).await {
        Ok(()) => ok_json(serde_json::json!({ "ok": true })),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

pub async fn review_leave_request(
    auth: AuthUser,
    Path(id): Path<i32>,
    State(state): State<AppState>,
    Json(req): Json<ReviewLeaveRequestPayload>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() && !auth.is_leader() {
        return err_resp(StatusCode::FORBIDDEN, "Chỉ Quản lý / HR / Admin mới có quyền duyệt đơn");
    }
    let st = req.status.trim();
    if st != "Approved" && st != "Rejected" && st != "Pending" {
        return err_resp(StatusCode::BAD_REQUEST, "Trạng thái không hợp lệ");
    }
    match db_attendance_suite::review_leave_request(
        &state.chamcong_pool,
        id,
        st,
        auth.claims.ma_nv.as_deref().or(Some(auth.claims.sub.as_str())),
        req.approver_note.as_deref(),
    )
    .await
    {
        Ok(()) => ok_json(serde_json::json!({ "ok": true })),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

pub async fn delete_leave_request(
    auth: AuthUser,
    Path(id): Path<i32>,
    State(state): State<AppState>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        let meta = match db_attendance_suite::get_leave_request_meta(&state.chamcong_pool, id).await {
            Ok(Some(m)) => m,
            Ok(None) => return err_resp(StatusCode::NOT_FOUND, "Không tìm thấy đơn"),
            Err(e) => return err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
        };
        let own = auth.claims.ma_nv.as_deref().unwrap_or("");
        if !meta.0.eq_ignore_ascii_case(own) || meta.1 != "Pending" {
            return err_resp(StatusCode::FORBIDDEN, "Chỉ có thể hủy đơn của chính mình khi đang Chờ duyệt");
        }
    }
    match db_attendance_suite::delete_leave_request(&state.chamcong_pool, id).await {
        Ok(()) => ok_json(serde_json::json!({ "ok": true })),
        Err(e) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}
