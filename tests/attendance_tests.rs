use chrono::{NaiveDate, NaiveDateTime};
use rust_decimal::Decimal;
use std::str::FromStr;

use hrm_chamcong_backend::config::ScheduleConfig;
use hrm_chamcong_backend::models::attendance::{CameraDailyAggregate, FormFillRecord};
use hrm_chamcong_backend::models::hanet::HanetWebhookPayload;
use hrm_chamcong_backend::services::sync::calculate_daily_attendance;

fn dt(s: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S").unwrap()
}

fn d(s: &str) -> NaiveDate {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
}

fn dec(s: &str) -> Decimal {
    Decimal::from_str(s).unwrap()
}

#[test]
fn test_hanet_webhook_deserialization_all_four_types() {
    let log_json = r#"{
      "action_type": "update",
      "aliasID": "HR001",
      "data_type": "log",
      "date": "2021-07-26 12:37:32",
      "detected_image_url": "https://static.hanet.ai/face/employee/4628/e68bf7fb-7a7f-43f6-b-3bf08bde8ca3.jpg",
      "deviceID": "2NRGrXYY",
      "deviceName": "2NRGrXYY",
      "hash": "74138197120b3dc17d943b3668f7ae70",
      "id": "c729a180-9f3c-4dde-a556-22539acea5a5",
      "keycode": "88474929BNVJFJDJ",
      "personID": "19599634311402042324",
      "personName": "hiếu nguyễn",
      "personTitle": "home",
      "placeID": 4628,
      "placeName": "Myhome",
      "mask": 0,
      "time": 1627277852344
    }"#;
    let p_log: HanetWebhookPayload = serde_json::from_str(log_json).unwrap();
    assert_eq!(p_log.data_type, "log");
    assert_eq!(p_log.place_id.as_deref(), Some("4628"));
    assert_eq!(p_log.normalized_alias_id().as_deref(), Some("HR001"));

    let dev_json = r#"{
      "action_type": "update",
      "data_type": "device",
      "date": "2020-12-11 11:14:40",
      "deviceID": "C20371B164",
      "deviceName": "C20371B164",
      "hash": "e4a296a0a9d3f958b4262d9680db4bee",
      "id": "de73e412-7baf-4237-9b09-7470eddd4996",
      "keycode": "",
      "placeID": "108",
      "placeName": "Team dev",
      "time": 1607660080000
    }"#;
    let p_dev: HanetWebhookPayload = serde_json::from_str(dev_json).unwrap();
    assert_eq!(p_dev.data_type, "device");
    assert_eq!(p_dev.place_id.as_deref(), Some("108"));

    let person_json = r#"{
      "keycode": "",
      "date": "2021-07-26 12:37:32",
      "personTitle": "home",
      "action_type": "add",
      "placeID": 4628,
      "avatar": "https://static.hanet.ai/face/employee/4628/e68bf7fb-7a7f-43f6-b-3bf08bde8ca3.jpg",
      "personName": "hiue",
      "aliasID": "",
      "data_type": "person",
      "personID": "19599634311402042324",
      "id": "c729a180-9f3c-4dde-a556-22539acea5a5",
      "time": 1627277852344,
      "personType": 0,
      "placeName": "Myhome",
      "hash": "74138197120b3dc17d943b3668f7ae70"
    }"#;
    let p_person: HanetWebhookPayload = serde_json::from_str(person_json).unwrap();
    assert_eq!(p_person.data_type, "person");
    assert_eq!(p_person.normalized_alias_id(), None);

    let place_json = r#"{
      "action_type": "update",
      "data_type": "place",
      "date": "2020-12-11 11:14:40",
      "hash": "e4a296a0a9d3f958b4262d9680db4bee",
      "id": "de73e412-7baf-4237-9b09-7470eddd4996",
      "keycode": "",
      "placeID": "108",
      "placeName": "Team dev",
      "time": 1607660080000
    }"#;
    let p_place: HanetWebhookPayload = serde_json::from_str(place_json).unwrap();
    assert_eq!(p_place.data_type, "place");
    assert_eq!(p_place.place_id.as_deref(), Some("108"));
}

#[test]
fn test_attendance_full_day_schedule_0700_1730() {
    let schedule = ScheduleConfig::default();
    let cam = CameraDailyAggregate {
        ma_nv: "HR001".to_string(),
        person_id: Some("19599634311402042324".to_string()),
        person_name: Some("Nguyen Van A".to_string()),
        place_id: Some("4628".to_string()),
        place_name: Some("HQ".to_string()),
        work_date: d("2026-12-02"),
        check_in_time: dt("2026-12-02 06:55:00"),
        check_out_time: Some(dt("2026-12-02 17:35:00")),
        check_in_image_url: Some("https://example.com/in.jpg".to_string()),
        check_out_image_url: Some("https://example.com/out.jpg".to_string()),
        total_checkin_count: 2,
    };

    let row = calculate_daily_attendance("HR001", d("2026-12-02"), Some(&cam), &[], &schedule);
    assert_eq!(row.month, 12);
    assert_eq!(row.year, 2026);
    assert_eq!(row.worked_hours, dec("9"));
    assert_eq!(row.late_minutes, 0);
    assert_eq!(row.early_leave_minutes, 0);
    assert_eq!(row.work_day_value, dec("1"));
    assert_eq!(row.attendance_status, "PRESENT");
    assert!(row.is_calculate);
}

#[test]
fn test_attendance_late_with_approved_di_tre_form() {
    let schedule = ScheduleConfig::default();
    let cam = CameraDailyAggregate {
        ma_nv: "HR002".to_string(),
        person_id: Some("P002".to_string()),
        person_name: None,
        place_id: None,
        place_name: None,
        work_date: d("2026-12-02"),
        check_in_time: dt("2026-12-02 08:00:00"),
        check_out_time: Some(dt("2026-12-02 17:30:00")),
        check_in_image_url: None,
        check_out_image_url: None,
        total_checkin_count: 2,
    };
    let form = FormFillRecord {
        id: 101,
        ma_nv: "HR002".to_string(),
        ten_nv: Some("Tran Thi B".to_string()),
        team: Some("Dev".to_string()),
        office: Some("HCM".to_string()),
        position: Some("Engineer".to_string()),
        servive: None,
        session: None,
        approver: Some("Leader".to_string()),
        date_time_leader_accept: Some(dt("2026-12-01 18:00:00")),
        from_date: dt("2026-12-02 07:00:00"),
        to_date: dt("2026-12-02 08:00:00"),
        total_day_off: 0.0,
        total_hours_di_tre: 1.0,
        total_hours_ve_som: 0.0,
        total_hours_go_out: 0.0,
        day_ot: 0.0,
    };

    let row = calculate_daily_attendance("HR002", d("2026-12-02"), Some(&cam), &[&form], &schedule);
    assert_eq!(row.late_minutes, 0);
    assert_eq!(row.early_leave_minutes, 0);
    assert_eq!(row.worked_hours, dec("8"));
    assert_eq!(row.attendance_status, "PRESENT");
    assert_eq!(row.form_fill_ids.as_deref(), Some("101"));
    assert_eq!(row.team.as_deref(), Some("Dev"));
}

#[test]
fn test_attendance_missing_checkout() {
    let schedule = ScheduleConfig::default();
    let cam = CameraDailyAggregate {
        ma_nv: "HR003".to_string(),
        person_id: Some("P003".to_string()),
        person_name: None,
        place_id: None,
        place_name: None,
        work_date: d("2026-12-02"),
        check_in_time: dt("2026-12-02 07:10:00"),
        check_out_time: None,
        check_in_image_url: None,
        check_out_image_url: None,
        total_checkin_count: 1,
    };

    let row = calculate_daily_attendance("HR003", d("2026-12-02"), Some(&cam), &[], &schedule);
    assert_eq!(row.late_minutes, 10);
    assert_eq!(row.attendance_status, "MISSING_CHECKOUT");
    assert!(!row.is_calculate);
}

#[test]
fn test_attendance_on_leave_without_camera() {
    let schedule = ScheduleConfig::default();
    let form = FormFillRecord {
        id: 202,
        ma_nv: "HR004".to_string(),
        ten_nv: Some("Le Van C".to_string()),
        team: None,
        office: None,
        position: None,
        servive: None,
        session: None,
        approver: Some("Leader".to_string()),
        date_time_leader_accept: Some(dt("2026-12-01 10:00:00")),
        from_date: dt("2026-12-02 00:00:00"),
        to_date: dt("2026-12-03 23:59:59"),
        total_day_off: 2.0,
        total_hours_di_tre: 0.0,
        total_hours_ve_som: 0.0,
        total_hours_go_out: 0.0,
        day_ot: 0.0,
    };

    let row = calculate_daily_attendance("HR004", d("2026-12-02"), None, &[&form], &schedule);
    assert_eq!(row.total_day_off, dec("1"));
    assert_eq!(row.work_day_value, dec("1"));
    assert_eq!(row.attendance_status, "ON_LEAVE");
    assert!(row.is_calculate);
}
