use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HrmNotificationsSummary {
    pub pending_leave_requests: i32,
    pub expiring_contracts_30d: i32,
    pub total_alerts: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HrmLeaveBalance {
    pub id: i32,
    pub ma_nv: String,
    pub year: i32,
    pub entitled_days: f64,
    pub carried_over_days: f64,
    pub used_days: f64,
    pub remaining_days: f64,
    pub notes: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct UpsertLeaveBalanceRequest {
    pub ma_nv: String,
    pub year: i32,
    pub entitled_days: f64,
    pub carried_over_days: Option<f64>,
    pub used_days: Option<f64>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HrmAttachmentMeta {
    pub id: i32,
    pub entity_type: String,
    pub entity_id: String,
    pub file_name: String,
    pub mime_type: String,
    pub file_size: i64,
    pub uploaded_by: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct UploadAttachmentRequest {
    pub entity_type: String,
    pub entity_id: String,
    pub file_name: String,
    pub mime_type: Option<String>,
    pub content_base64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HrmAuditLog {
    pub id: i32,
    pub actor_ma_nv: Option<String>,
    pub actor_name: Option<String>,
    pub action: String,
    pub entity_type: String,
    pub entity_id: Option<String>,
    pub summary: String,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateAuditLogRequest {
    pub action: String,
    pub entity_type: String,
    pub entity_id: Option<String>,
    pub summary: String,
}
