use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserInfo {
    pub id: i32,
    pub username: String,
    pub full_name: String,
    pub email: Option<String>,
    pub ma_nv: Option<String>,
    pub role: String,
    pub department: Option<String>,
    pub department_code: Option<String>,
    pub group_code: Option<String>,
    pub group_leader: bool,
}

#[derive(Debug, Clone)]
pub struct UserRecord {
    pub user: UserInfo,
    pub password_hash: String,
    pub is_active: bool,
}

#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

#[derive(Debug, Serialize)]
pub struct LoginResponse {
    pub token: String,
    pub user: UserInfo,
}

#[derive(Debug, Clone, Serialize)]
pub struct AccountProfile {
    pub account_id: Option<i32>,
    pub user_id: Option<String>,
    pub ma_nv: String,
    pub ten_nv: String,
    pub ten_eng: Option<String>,
    pub email: Option<String>,
    pub ezequote_email: Option<String>,
    pub phone: Option<String>,
    pub department_code: Option<String>,
    pub department: Option<String>,
    pub group_code: Option<String>,
    pub position_code: Option<String>,
    pub office: Option<String>,
    pub team_form_fill: Option<String>,
    pub office_form_fill: Option<String>,
    pub start_date: Option<String>,
    pub group_leader: bool,
    pub role: String,
    pub status: bool,
}

#[derive(Debug, Deserialize)]
pub struct UpdateAccountStatusRequest {
    pub status: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct UpdateMyProfileRequest {
    pub ten_eng: Option<String>,
    pub birth_date: Option<String>,
    pub gender: Option<bool>,
    pub hometown: Option<String>,
    pub id_card: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub bank_account: Option<String>,
    pub tax_code: Option<String>,
    pub social_insurance_code: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ChangePasswordRequest {
    pub current_password: String,
    pub new_password: String,
}
