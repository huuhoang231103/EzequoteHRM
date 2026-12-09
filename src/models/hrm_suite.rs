use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
pub struct HrmSuiteOverview {
    pub contracts_expiring_30d: i64,
    pub contracts_expired: i64,
    pub open_lifecycle_tasks: i64,
    pub open_jobs: i64,
    pub active_candidates: i64,
    pub interview_candidates: i64,
    pub kpi_pending_review: i64,
    pub kpi_avg_score: Option<f64>,
    pub assigned_assets: i64,
    pub ongoing_trainings: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmContract {
    pub id: i32,
    pub ma_nv: String,
    pub contract_no: String,
    pub contract_type: String,
    pub start_date: String,
    pub end_date: Option<String>,
    pub job_title: Option<String>,
    pub department: Option<String>,
    pub work_location: Option<String>,
    pub status: String,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateContractRequest {
    pub ma_nv: String,
    pub contract_no: String,
    pub contract_type: String,
    pub start_date: String,
    pub end_date: Option<String>,
    pub job_title: Option<String>,
    pub department: Option<String>,
    pub work_location: Option<String>,
    pub status: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateContractRequest {
    pub contract_no: Option<String>,
    pub contract_type: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub job_title: Option<String>,
    pub department: Option<String>,
    pub work_location: Option<String>,
    pub status: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmLifecycleTask {
    pub id: i32,
    pub ma_nv: String,
    pub flow_type: String,
    pub title: String,
    pub category: String,
    pub due_date: Option<String>,
    pub assignee: Option<String>,
    pub is_done: bool,
    pub completed_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateLifecycleTaskRequest {
    pub ma_nv: String,
    pub flow_type: String,
    pub title: String,
    pub category: Option<String>,
    pub due_date: Option<String>,
    pub assignee: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateLifecycleTaskRequest {
    pub title: Option<String>,
    pub category: Option<String>,
    pub due_date: Option<String>,
    pub assignee: Option<String>,
    pub is_done: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmJobOpening {
    pub id: i32,
    pub title: String,
    pub department: Option<String>,
    pub office: Option<String>,
    pub employment_type: String,
    pub headcount: i32,
    pub priority: String,
    pub status: String,
    pub description: Option<String>,
    pub candidate_count: i64,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateJobOpeningRequest {
    pub title: String,
    pub department: Option<String>,
    pub office: Option<String>,
    pub employment_type: Option<String>,
    pub headcount: Option<i32>,
    pub priority: Option<String>,
    pub status: Option<String>,
    pub description: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateJobOpeningRequest {
    pub title: Option<String>,
    pub department: Option<String>,
    pub office: Option<String>,
    pub employment_type: Option<String>,
    pub headcount: Option<i32>,
    pub priority: Option<String>,
    pub status: Option<String>,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmCandidate {
    pub id: i32,
    pub job_id: i32,
    pub job_title: Option<String>,
    pub full_name: String,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub source: Option<String>,
    pub stage: String,
    pub rating: i32,
    pub interview_date: Option<String>,
    pub notes: Option<String>,
    pub hired_ma_nv: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct UpsertCandidateRequest {
    pub job_id: Option<i32>,
    pub full_name: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub source: Option<String>,
    pub stage: Option<String>,
    pub rating: Option<i32>,
    pub interview_date: Option<String>,
    pub notes: Option<String>,
    pub hired_ma_nv: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmKpiGoal {
    pub id: i32,
    pub ma_nv: String,
    pub cycle: String,
    pub title: String,
    pub metric_target: Option<String>,
    pub weight: i32,
    pub self_score: Option<f64>,
    pub manager_score: Option<f64>,
    pub status: String,
    pub self_comment: Option<String>,
    pub manager_comment: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateKpiGoalRequest {
    pub ma_nv: String,
    pub cycle: String,
    pub title: String,
    pub metric_target: Option<String>,
    pub weight: Option<i32>,
    pub status: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateKpiGoalRequest {
    pub title: Option<String>,
    pub metric_target: Option<String>,
    pub weight: Option<i32>,
    pub self_score: Option<f64>,
    pub manager_score: Option<f64>,
    pub status: Option<String>,
    pub self_comment: Option<String>,
    pub manager_comment: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmAsset {
    pub id: i32,
    pub asset_code: String,
    pub name: String,
    pub category: String,
    pub serial_no: Option<String>,
    pub assigned_ma_nv: Option<String>,
    pub assigned_date: Option<String>,
    pub condition_status: String,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateAssetRequest {
    pub asset_code: String,
    pub name: String,
    pub category: String,
    pub serial_no: Option<String>,
    pub assigned_ma_nv: Option<String>,
    pub assigned_date: Option<String>,
    pub condition_status: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateAssetRequest {
    pub asset_code: Option<String>,
    pub name: Option<String>,
    pub category: Option<String>,
    pub serial_no: Option<String>,
    pub assigned_ma_nv: Option<String>,
    pub assigned_date: Option<String>,
    pub condition_status: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmTraining {
    pub id: i32,
    pub title: String,
    pub category: Option<String>,
    pub trainer: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub status: String,
    pub participants: Option<String>,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateTrainingRequest {
    pub title: String,
    pub category: Option<String>,
    pub trainer: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub status: Option<String>,
    pub participants: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateTrainingRequest {
    pub title: Option<String>,
    pub category: Option<String>,
    pub trainer: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub status: Option<String>,
    pub participants: Option<String>,
    pub notes: Option<String>,
}
