use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use tracing::error;

use crate::db_hrm_suite;
use crate::handlers::auth::AuthUser;
use crate::models::hrm_suite::{
    CreateAssetRequest, CreateContractRequest, CreateJobOpeningRequest, CreateKpiGoalRequest,
    CreateLifecycleTaskRequest, CreateTrainingRequest, UpdateAssetRequest, UpdateContractRequest,
    UpdateJobOpeningRequest, UpdateKpiGoalRequest, UpdateLifecycleTaskRequest,
    UpdateTrainingRequest, UpsertCandidateRequest,
};
use crate::state::AppState;

fn err_resp(status: StatusCode, msg: impl Into<String>) -> impl IntoResponse {
    (status, Json(serde_json::json!({ "error": msg.into() })))
}

fn forbidden() -> impl IntoResponse {
    err_resp(StatusCode::FORBIDDEN, "Admin or HR permission required")
}

#[derive(Debug, Deserialize)]
pub struct MaNvQuery {
    pub ma_nv: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct JobIdQuery {
    pub job_id: Option<i32>,
}

#[derive(Debug, Deserialize)]
pub struct KpiQuery {
    pub ma_nv: Option<String>,
    pub cycle: Option<String>,
}

/// GET /api/hrm/overview
pub async fn get_overview(_auth: AuthUser, State(state): State<AppState>) -> impl IntoResponse {
    match db_hrm_suite::fetch_overview(&state.chamcong_pool).await {
        Ok(data) => (StatusCode::OK, Json(serde_json::json!(data))).into_response(),
        Err(err) => {
            error!(?err, "Failed to fetch HRM suite overview");
            err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response()
        }
    }
}

// ---------- Contracts ----------

pub async fn list_contracts(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(q): Query<MaNvQuery>,
) -> impl IntoResponse {
    let filter_ma_nv = if auth.is_admin_or_hr() {
        q.ma_nv.as_deref()
    } else {
        Some(auth.claims.sub.as_str())
    };
    match db_hrm_suite::list_contracts(&state.chamcong_pool, filter_ma_nv).await {
        Ok(rows) => (StatusCode::OK, Json(serde_json::json!(rows))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn create_contract(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<CreateContractRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    if req.ma_nv.trim().is_empty()
        || req.contract_no.trim().is_empty()
        || req.start_date.trim().is_empty()
    {
        return err_resp(
            StatusCode::BAD_REQUEST,
            "ma_nv, contract_no, start_date are required",
        )
        .into_response();
    }
    match db_hrm_suite::create_contract(&state.chamcong_pool, &req).await {
        Ok(id) => (StatusCode::CREATED, Json(serde_json::json!({ "id": id }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn update_contract(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
    Json(req): Json<UpdateContractRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    match db_hrm_suite::update_contract(&state.chamcong_pool, id, &req).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn delete_contract(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    match db_hrm_suite::delete_contract(&state.chamcong_pool, id).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

// ---------- Lifecycle Tasks ----------

pub async fn list_lifecycle(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(q): Query<MaNvQuery>,
) -> impl IntoResponse {
    let filter_ma_nv = if auth.is_admin_or_hr() {
        q.ma_nv.as_deref()
    } else {
        Some(auth.claims.sub.as_str())
    };
    match db_hrm_suite::list_lifecycle_tasks(&state.chamcong_pool, filter_ma_nv).await {
        Ok(rows) => (StatusCode::OK, Json(serde_json::json!(rows))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn create_lifecycle(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<CreateLifecycleTaskRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    if req.ma_nv.trim().is_empty() || req.title.trim().is_empty() {
        return err_resp(StatusCode::BAD_REQUEST, "ma_nv and title are required").into_response();
    }
    match db_hrm_suite::create_lifecycle_task(&state.chamcong_pool, &req).await {
        Ok(id) => (StatusCode::CREATED, Json(serde_json::json!({ "id": id }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn update_lifecycle(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
    Json(req): Json<UpdateLifecycleTaskRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    match db_hrm_suite::update_lifecycle_task(&state.chamcong_pool, id, &req).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn delete_lifecycle(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    match db_hrm_suite::delete_lifecycle_task(&state.chamcong_pool, id).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

// ---------- Recruitment: Jobs & Candidates ----------

pub async fn list_jobs(_auth: AuthUser, State(state): State<AppState>) -> impl IntoResponse {
    match db_hrm_suite::list_jobs(&state.chamcong_pool).await {
        Ok(rows) => (StatusCode::OK, Json(serde_json::json!(rows))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn create_job(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<CreateJobOpeningRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    if req.title.trim().is_empty() {
        return err_resp(StatusCode::BAD_REQUEST, "title is required").into_response();
    }
    match db_hrm_suite::create_job(&state.chamcong_pool, &req).await {
        Ok(id) => (StatusCode::CREATED, Json(serde_json::json!({ "id": id }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn update_job(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
    Json(req): Json<UpdateJobOpeningRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    match db_hrm_suite::update_job(&state.chamcong_pool, id, &req).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn delete_job(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    match db_hrm_suite::delete_job(&state.chamcong_pool, id).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn list_candidates(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(q): Query<JobIdQuery>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() && !auth.is_leader() {
        return forbidden().into_response();
    }
    match db_hrm_suite::list_candidates(&state.chamcong_pool, q.job_id).await {
        Ok(rows) => (StatusCode::OK, Json(serde_json::json!(rows))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn create_candidate(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<UpsertCandidateRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    if req.full_name.as_deref().unwrap_or("").trim().is_empty() || req.job_id.unwrap_or(0) <= 0 {
        return err_resp(
            StatusCode::BAD_REQUEST,
            "job_id and full_name are required",
        )
        .into_response();
    }
    match db_hrm_suite::create_candidate(&state.chamcong_pool, &req).await {
        Ok(id) => (StatusCode::CREATED, Json(serde_json::json!({ "id": id }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn update_candidate(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
    Json(req): Json<UpsertCandidateRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    match db_hrm_suite::update_candidate(&state.chamcong_pool, id, &req).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn delete_candidate(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    match db_hrm_suite::delete_candidate(&state.chamcong_pool, id).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

// ---------- KPI / OKR ----------

pub async fn list_kpi(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(q): Query<KpiQuery>,
) -> impl IntoResponse {
    let filter_ma_nv = if auth.is_admin_or_hr() || auth.is_leader() {
        q.ma_nv.as_deref()
    } else {
        Some(auth.claims.sub.as_str())
    };
    match db_hrm_suite::list_kpi_goals(&state.chamcong_pool, filter_ma_nv, q.cycle.as_deref()).await
    {
        Ok(rows) => (StatusCode::OK, Json(serde_json::json!(rows))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn create_kpi(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<CreateKpiGoalRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() && !auth.is_leader() && req.ma_nv.trim() != auth.claims.sub {
        return forbidden().into_response();
    }
    if req.ma_nv.trim().is_empty() || req.cycle.trim().is_empty() || req.title.trim().is_empty() {
        return err_resp(
            StatusCode::BAD_REQUEST,
            "ma_nv, cycle, title are required",
        )
        .into_response();
    }
    match db_hrm_suite::create_kpi_goal(&state.chamcong_pool, &req).await {
        Ok(id) => (StatusCode::CREATED, Json(serde_json::json!({ "id": id }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn update_kpi(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
    Json(req): Json<UpdateKpiGoalRequest>,
) -> impl IntoResponse {
    let is_mgr = auth.is_admin_or_hr() || auth.is_leader();
    if !is_mgr {
        let owner = db_hrm_suite::get_kpi_goal_owner(&state.chamcong_pool, id)
            .await
            .ok()
            .flatten();
        if owner.as_deref() != Some(auth.claims.sub.as_str()) {
            return forbidden().into_response();
        }
        if req.manager_score.is_some()
            || req.manager_comment.is_some()
            || req.status.as_deref() == Some("Approved")
        {
            return forbidden().into_response();
        }
    }
    match db_hrm_suite::update_kpi_goal(&state.chamcong_pool, id, &req).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn delete_kpi(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() && !auth.is_leader() {
        return forbidden().into_response();
    }
    match db_hrm_suite::delete_kpi_goal(&state.chamcong_pool, id).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

// ---------- Assets ----------

pub async fn list_assets(
    auth: AuthUser,
    State(state): State<AppState>,
    Query(q): Query<MaNvQuery>,
) -> impl IntoResponse {
    let filter_ma_nv = if auth.is_admin_or_hr() {
        q.ma_nv.as_deref()
    } else {
        Some(auth.claims.sub.as_str())
    };
    match db_hrm_suite::list_assets(&state.chamcong_pool, filter_ma_nv).await {
        Ok(rows) => (StatusCode::OK, Json(serde_json::json!(rows))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn create_asset(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<CreateAssetRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    if req.asset_code.trim().is_empty() || req.name.trim().is_empty() {
        return err_resp(StatusCode::BAD_REQUEST, "asset_code and name are required")
            .into_response();
    }
    match db_hrm_suite::create_asset(&state.chamcong_pool, &req).await {
        Ok(id) => (StatusCode::CREATED, Json(serde_json::json!({ "id": id }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn update_asset(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
    Json(req): Json<UpdateAssetRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    match db_hrm_suite::update_asset(&state.chamcong_pool, id, &req).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn delete_asset(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    match db_hrm_suite::delete_asset(&state.chamcong_pool, id).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

// ---------- Trainings ----------

pub async fn list_trainings(_auth: AuthUser, State(state): State<AppState>) -> impl IntoResponse {
    match db_hrm_suite::list_trainings(&state.chamcong_pool).await {
        Ok(rows) => (StatusCode::OK, Json(serde_json::json!(rows))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn create_training(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<CreateTrainingRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    if req.title.trim().is_empty() {
        return err_resp(StatusCode::BAD_REQUEST, "title is required").into_response();
    }
    match db_hrm_suite::create_training(&state.chamcong_pool, &req).await {
        Ok(id) => (StatusCode::CREATED, Json(serde_json::json!({ "id": id }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn update_training(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
    Json(req): Json<UpdateTrainingRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    match db_hrm_suite::update_training(&state.chamcong_pool, id, &req).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}

pub async fn delete_training(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<i32>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() {
        return forbidden().into_response();
    }
    match db_hrm_suite::delete_training(&state.chamcong_pool, id).await {
        Ok(()) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response(),
        Err(err) => err_resp(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()).into_response(),
    }
}
