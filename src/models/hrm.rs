use chrono::{NaiveDate, NaiveDateTime};
use serde::Serialize;

/// Read-only employee summary & profile fields from `Ezequotepersonalmanagement.dbo.NhanVien`.
#[derive(Debug, Clone, Serialize)]
pub struct HrmEmployeeRecord {
    pub ma_nv: String,
    pub ten_nv: Option<String>,
    pub ten_eng: Option<String>,
    pub department_code: Option<String>,
    pub department: Option<String>,
    pub position_code: Option<String>,
    pub group_code: Option<String>,
    pub office: Option<String>,
    pub team_form_fill: Option<String>,
    pub office_form_fill: Option<String>,
    pub email: Option<String>,
    pub ezequote_email: Option<String>,
    pub phone: Option<String>,
    pub birth_date: Option<NaiveDate>,
    pub gender: Option<bool>,
    pub marital_status: Option<bool>,
    pub hometown: Option<String>,
    pub id_card: Option<String>,
    pub id_card_date: Option<NaiveDate>,
    pub id_card_place: Option<String>,
    pub bank_account: Option<String>,
    pub tax_code: Option<String>,
    pub social_insurance_code: Option<String>,
    pub start_date: Option<NaiveDate>,
    pub contract_date: Option<String>,
    pub is_signed_contract: Option<bool>,
    pub group_leader: bool,
    pub is_deleted: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmPeriodNote {
    pub kind: String, // "probation" | "maternity" | "resigned"
    pub from_date: Option<NaiveDate>,
    pub to_date: Option<NaiveDate>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmEmployeeDetailResponse {
    pub employee: HrmEmployeeRecord,
    pub periods: Vec<HrmPeriodNote>,
}

/// Read-only monthly leave & attendance summary from `tblFinalsChamCong` + `BangChamCongChiTiet`.
#[derive(Debug, Clone, Serialize)]
pub struct HrmMonthlyRecord {
    pub ma_cc: i32,
    pub ma_nv: String,
    pub ten_nv: Option<String>,
    pub ten_eng: Option<String>,
    pub department: Option<String>,
    pub group_code: Option<String>,
    pub office: Option<String>,
    pub month: i32,
    pub year: i32,
    pub prev_leave_balance: Option<f64>,
    pub days_off: Option<f64>,
    pub unpaid_days_off: Option<f64>,
    pub remaining_leave: Option<f64>,
    pub late_minutes: Option<f64>,
    pub early_leave_minutes: Option<f64>,
    pub go_out_hours: Option<f64>,
    pub weekend_ot_days: Option<f64>,
    pub prev_urgent_count: Option<i32>,
    pub current_urgent_count: Option<i32>,
    pub note: Option<String>,
    pub is_locked: Option<i32>,
    pub timesheet_json: Option<String>,
    pub timesheet_updated_at: Option<NaiveDateTime>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmMonthlyMeta {
    pub month: i32,
    pub year: i32,
    pub standard_work_days: Option<i32>,
    pub is_closed: Option<bool>,
    pub created_at: Option<NaiveDateTime>,
    pub created_by: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmMonthlyResponse {
    pub meta: HrmMonthlyMeta,
    pub records: Vec<HrmMonthlyRecord>,
}

/// Read-only overtime registration record from `tblRegOT`.
#[derive(Debug, Clone, Serialize)]
pub struct HrmOvertimeRecord {
    pub uuid: String,
    pub ma_nv: String,
    pub ten_nv: Option<String>,
    pub ten_eng: Option<String>,
    pub department: Option<String>,
    pub group_code: Option<String>,
    pub office: Option<String>,
    pub ot_date: NaiveDate,
    pub month: i32,
    pub year: i32,
    pub approved: bool,
}

/// Read-only monthly calculated timesheet combining `BangChamCongChiTiet` (official sheet)
/// and `ChamCongDB.dbo.tblChamCong` (realtime camera & forms).
#[derive(Debug, Clone, Serialize)]
pub struct HrmTimesheetRow {
    pub ma_nv: String,
    pub ten_nv: Option<String>,
    pub ten_eng: Option<String>,
    pub department: Option<String>,
    pub team: Option<String>,
    pub office: Option<String>,
    pub total_days_recorded: i32,
    pub on_time_days: i32,
    pub late_or_early_days: i32,
    pub missing_checkout_days: i32,
    pub total_work_days: f64,
    pub total_worked_hours: f64,
    pub total_leave_days: f64,
    pub form_leave_days: f64,
    pub holiday_days: f64,
    pub actual_work_days: f64,
    pub total_late_minutes: i32,
    pub total_early_minutes: i32,
    pub total_ot_days: f64,
    pub sheet_work_days: Option<f64>,
    pub sheet_off_days: Option<i32>,
    pub sheet_note: Option<String>,
    pub sheet_days: Option<Vec<String>>,
    pub form_leave_dates: Vec<HrmDayLeaveTag>,
    pub form_leave_details: Vec<HrmLeaveFormItem>,
    pub ot_valid_days: Vec<u32>,
    pub ot_missing_scan_days: Vec<u32>,
    pub ot_unregistered_weekend_days: Vec<u32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmDayLeaveTag {
    pub day: u32,
    pub days_off: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmLeaveFormItem {
    pub form_id: i32,
    pub from_date: NaiveDate,
    pub to_date: NaiveDate,
    pub servive: Option<String>,
    pub session: Option<String>,
    pub days_off: f64,
    pub approver: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmHolidayRecord {
    pub id: i32,
    pub holiday_date: NaiveDate,
    pub name: String,
    pub is_paid: bool,
    pub note: Option<String>,
    pub source: String, // "chamcong" | "hr"
}

#[derive(Debug, Clone, serde::Deserialize)]
pub struct UpsertHolidayRequest {
    pub holiday_date: NaiveDate,
    pub name: String,
    pub is_paid: Option<bool>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HrmTimesheetResponse {
    pub month: i32,
    pub year: i32,
    pub standard_work_days: Option<i32>,
    pub is_closed: Option<bool>,
    pub rows: Vec<HrmTimesheetRow>,
}
