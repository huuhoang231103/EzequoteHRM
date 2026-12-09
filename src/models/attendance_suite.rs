use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HrmShift {
    pub id: i32,
    pub code: String,
    pub name: String,
    pub start_time: String,
    pub end_time: String,
    pub break_minutes: i32,
    pub work_days: String,
    pub color: String,
    pub is_default: bool,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateShiftRequest {
    pub code: String,
    pub name: String,
    pub start_time: String,
    pub end_time: String,
    pub break_minutes: Option<i32>,
    pub work_days: Option<String>,
    pub color: Option<String>,
    pub is_default: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HrmShiftAssignment {
    pub id: i32,
    pub shift_id: i32,
    pub shift_code: Option<String>,
    pub shift_name: Option<String>,
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub target_type: String,
    pub target_value: String,
    pub from_date: String,
    pub to_date: String,
    pub days_of_week: String,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateShiftAssignmentRequest {
    pub shift_id: i32,
    pub target_type: String,
    pub target_value: String,
    pub from_date: String,
    pub to_date: String,
    pub days_of_week: String,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HrmLeaveRequest {
    pub id: i32,
    pub ma_nv: String,
    pub employee_name: Option<String>,
    pub department: Option<String>,
    pub request_type: String,
    pub from_date: String,
    pub to_date: String,
    pub session: String,
    pub days_or_hours: f64,
    pub reason: Option<String>,
    pub status: String,
    pub approver_ma_nv: Option<String>,
    pub approver_note: Option<String>,
    pub approved_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateLeaveRequestPayload {
    pub ma_nv: Option<String>,
    pub employee_name: Option<String>,
    pub department: Option<String>,
    pub request_type: String,
    pub from_date: String,
    pub to_date: String,
    pub session: Option<String>,
    pub days_or_hours: Option<f64>,
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ReviewLeaveRequestPayload {
    pub status: String,
    pub approver_note: Option<String>,
}
