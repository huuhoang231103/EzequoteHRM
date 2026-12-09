use chrono::{NaiveDate, NaiveDateTime};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone)]
pub struct CameraDailyAggregate {
    pub ma_nv: String,
    pub person_id: Option<String>,
    pub person_name: Option<String>,
    pub place_id: Option<String>,
    pub place_name: Option<String>,
    pub work_date: NaiveDate,
    pub check_in_time: NaiveDateTime,
    pub check_out_time: Option<NaiveDateTime>,
    pub check_in_image_url: Option<String>,
    pub check_out_image_url: Option<String>,
    pub total_checkin_count: i32,
}

#[derive(Debug, Clone, Serialize)]
pub struct FormFillRecord {
    pub id: i32,
    pub ma_nv: String,
    pub ten_nv: Option<String>,
    pub ten_eng: Option<String>,
    pub team: Option<String>,
    pub office: Option<String>,
    pub position: Option<String>,
    pub servive: Option<String>,
    pub session: Option<String>,
    pub approver: Option<String>,
    pub date_time_leader_accept: Option<NaiveDateTime>,
    pub from_date: NaiveDateTime,
    pub to_date: NaiveDateTime,
    pub total_day_off: f64,
    pub total_hours_di_tre: f64,
    pub total_hours_ve_som: f64,
    pub total_hours_go_out: f64,
    pub day_ot: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChamCongRow {
    pub ma_nv: String,
    pub person_id: Option<String>,
    pub ten_nv: Option<String>,
    pub team: Option<String>,
    pub office: Option<String>,
    pub position: Option<String>,
    pub work_date: NaiveDate,
    pub month: u8,
    pub year: i16,
    pub place_id: Option<String>,
    pub place_name: Option<String>,
    pub check_in_time: Option<NaiveDateTime>,
    pub check_out_time: Option<NaiveDateTime>,
    pub check_in_image_url: Option<String>,
    pub check_out_image_url: Option<String>,
    pub total_checkin_count: i32,
    pub worked_hours: Decimal,
    pub late_minutes: i32,
    pub early_leave_minutes: i32,
    pub form_fill_ids: Option<String>,
    pub servive: Option<String>,
    pub session: Option<String>,
    pub approver: Option<String>,
    pub date_time_leader_accept: Option<NaiveDateTime>,
    pub total_day_off: Decimal,
    pub total_hours_di_tre: Decimal,
    pub total_hours_ve_som: Decimal,
    pub total_hours_go_out: Decimal,
    pub day_ot: Decimal,
    pub work_day_value: Decimal,
    pub attendance_status: String,
    pub is_calculate: bool,
    pub note: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct SyncRequest {
    pub from_date: Option<NaiveDate>,
    pub to_date: Option<NaiveDate>,
    pub ma_nv: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct SyncResult {
    pub from_date: NaiveDate,
    pub to_date: NaiveDate,
    pub camera_records: usize,
    pub form_records: usize,
    pub upserted_rows: usize,
}

#[derive(Debug, Deserialize)]
pub struct ChamCongQuery {
    pub from_date: Option<NaiveDate>,
    pub to_date: Option<NaiveDate>,
    pub ma_nv: Option<String>,
}
