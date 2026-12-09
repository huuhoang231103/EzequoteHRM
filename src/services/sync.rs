use anyhow::Result;
use chrono::{Datelike, NaiveDate, NaiveDateTime, NaiveTime};
use rust_decimal::prelude::FromPrimitive;
use rust_decimal::Decimal;
use std::collections::{BTreeSet, HashMap};
use tracing::{info, warn};

use crate::config::ScheduleConfig;
use crate::db::{self, MssqlPool};
use crate::models::attendance::{CameraDailyAggregate, ChamCongRow, FormFillRecord, SyncResult};

fn round_decimal_2(val: f64) -> Decimal {
    Decimal::from_f64((val * 100.0).round() / 100.0).unwrap_or(Decimal::ZERO)
}

/// Computes overlap in seconds between `[a_start, a_end]` and `[b_start, b_end]`.
fn overlap_seconds(
    a_start: NaiveTime,
    a_end: NaiveTime,
    b_start: NaiveTime,
    b_end: NaiveTime,
) -> i64 {
    let start = a_start.max(b_start);
    let end = a_end.min(b_end);
    if end > start {
        (end - start).num_seconds()
    } else {
        0
    }
}

/// Pure attendance calculation for a single `(MaNV, WorkDate)`.
pub fn calculate_daily_attendance(
    ma_nv: &str,
    work_date: NaiveDate,
    camera: Option<&CameraDailyAggregate>,
    forms: &[&FormFillRecord],
    schedule: &ScheduleConfig,
) -> ChamCongRow {
    let mut total_day_off = 0.0_f64;
    let mut total_hours_di_tre = 0.0_f64;
    let mut total_hours_ve_som = 0.0_f64;
    let mut total_hours_go_out = 0.0_f64;
    let mut day_ot = 0.0_f64;
    let mut form_ids = Vec::with_capacity(forms.len());

    let mut ten_nv: Option<String> = camera.and_then(|c| c.person_name.clone());
    let mut team: Option<String> = None;
    let mut office: Option<String> = None;
    let mut position: Option<String> = None;
    let mut servive: Option<String> = None;
    let mut session: Option<String> = None;
    let mut approver: Option<String> = None;
    let mut date_time_leader_accept: Option<NaiveDateTime> = None;

    for form in forms {
        form_ids.push(form.id.to_string());
        if ten_nv.is_none() {
            ten_nv = form.ten_nv.clone();
        }
        if team.is_none() {
            team = form.team.clone();
        }
        if office.is_none() {
            office = form.office.clone();
        }
        if position.is_none() {
            position = form.position.clone();
        }
        if servive.is_none() {
            servive = form.servive.clone();
        }
        if session.is_none() {
            session = form.session.clone();
        }
        if approver.is_none() {
            approver = form.approver.clone();
        }
        if date_time_leader_accept.is_none() {
            date_time_leader_accept = form.date_time_leader_accept;
        }

        let span_days = (form.to_date.date() - form.from_date.date()).num_days().max(0) + 1;
        let day_fraction = 1.0 / (span_days as f64);

        total_day_off += form.total_day_off * day_fraction;
        total_hours_di_tre += form.total_hours_di_tre;
        total_hours_ve_som += form.total_hours_ve_som;
        total_hours_go_out += form.total_hours_go_out;
        day_ot += form.day_ot * day_fraction;
    }

    let total_day_off = total_day_off.min(1.0);
    let form_fill_ids = if form_ids.is_empty() {
        None
    } else {
        Some(form_ids.join(","))
    };

    let (
        person_id,
        place_id,
        place_name,
        check_in_time,
        check_out_time,
        check_in_image_url,
        check_out_image_url,
        total_checkin_count,
        worked_hours,
        late_minutes,
        early_leave_minutes,
        work_day_value,
        attendance_status,
        is_calculate,
    ) = if let Some(cam) = camera {
        let in_time = cam.check_in_time.time();

        let raw_late_mins = if in_time > schedule.work_start {
            let mins = (in_time - schedule.work_start).num_minutes();
            if mins > schedule.late_grace_minutes {
                mins
            } else {
                0
            }
        } else {
            0
        };
        let approved_late_mins = (total_hours_di_tre * 60.0).round() as i64;
        let late_mins = (raw_late_mins - approved_late_mins).max(0) as i32;

        if let Some(out_dt) = cam.check_out_time {
            let out_time = out_dt.time();

            let raw_early_mins = if out_time < schedule.work_end {
                (schedule.work_end - out_time).num_minutes()
            } else {
                0
            };
            let approved_early_mins = (total_hours_ve_som * 60.0).round() as i64;
            let early_mins = (raw_early_mins - approved_early_mins).max(0) as i32;

            let gross_secs = overlap_seconds(in_time, out_time, schedule.work_start, schedule.work_end);
            let lunch_secs = overlap_seconds(in_time, out_time, schedule.lunch_start, schedule.lunch_end);
            let net_hours = ((gross_secs - lunch_secs).max(0) as f64) / 3600.0;

            let std_hours = if schedule.standard_work_hours > 0.0 {
                schedule.standard_work_hours
            } else {
                9.0
            };
            let day_val = ((net_hours / std_hours) + total_day_off).min(1.0);

            let status = match (late_mins > 0, early_mins > 0) {
                (true, true) => "LATE_AND_EARLY",
                (true, false) => "LATE",
                (false, true) => "EARLY_LEAVE",
                (false, false) => "PRESENT",
            };

            (
                cam.person_id.clone(),
                cam.place_id.clone(),
                cam.place_name.clone(),
                Some(cam.check_in_time),
                Some(out_dt),
                cam.check_in_image_url.clone(),
                cam.check_out_image_url.clone(),
                cam.total_checkin_count,
                net_hours,
                late_mins,
                early_mins,
                day_val,
                status.to_string(),
                true,
            )
        } else {
            (
                cam.person_id.clone(),
                cam.place_id.clone(),
                cam.place_name.clone(),
                Some(cam.check_in_time),
                None,
                cam.check_in_image_url.clone(),
                None,
                cam.total_checkin_count,
                0.0,
                late_mins,
                0,
                total_day_off.min(1.0),
                "MISSING_CHECKOUT".to_string(),
                false,
            )
        }
    } else {
        let status = if total_day_off > 0.0 {
            "ON_LEAVE"
        } else {
            "ABSENT"
        };
        (
            None,
            None,
            None,
            None,
            None,
            None,
            None,
            0,
            0.0,
            0,
            0,
            total_day_off.min(1.0),
            status.to_string(),
            true,
        )
    };

    ChamCongRow {
        ma_nv: ma_nv.to_string(),
        person_id,
        ten_nv,
        team,
        office,
        position,
        work_date,
        month: work_date.month() as u8,
        year: work_date.year() as i16,
        place_id,
        place_name,
        check_in_time,
        check_out_time,
        check_in_image_url,
        check_out_image_url,
        total_checkin_count,
        worked_hours: round_decimal_2(worked_hours),
        late_minutes,
        early_leave_minutes,
        form_fill_ids,
        servive,
        session,
        approver,
        date_time_leader_accept,
        total_day_off: round_decimal_2(total_day_off),
        total_hours_di_tre: round_decimal_2(total_hours_di_tre),
        total_hours_ve_som: round_decimal_2(total_hours_ve_som),
        total_hours_go_out: round_decimal_2(total_hours_go_out),
        day_ot: round_decimal_2(day_ot),
        work_day_value: round_decimal_2(work_day_value),
        attendance_status,
        is_calculate,
        note: None,
    }
}

/// Synchronizes camera logs (`ChamCongDB`) and approved forms (`tblFormFill`) into `tblChamCong`.
pub async fn sync_attendance_range(
    chamcong_pool: &MssqlPool,
    hrm_pool: &MssqlPool,
    schedule: &ScheduleConfig,
    from_date: NaiveDate,
    to_date: NaiveDate,
    ma_nv_filter: Option<&str>,
) -> Result<SyncResult> {
    let camera_aggs =
        db::fetch_camera_aggregates(chamcong_pool, from_date, to_date, ma_nv_filter).await?;

    let forms = match db::fetch_approved_forms(hrm_pool, Some(from_date), Some(to_date), ma_nv_filter).await {
        Ok(f) => f,
        Err(err) => {
            warn!(?err, "Failed to read tblFormFill from HRM DB; continuing with camera data only");
            Vec::new()
        }
    };

    let mut cam_map: HashMap<(String, NaiveDate), CameraDailyAggregate> =
        HashMap::with_capacity(camera_aggs.len());
    let mut keys: BTreeSet<(String, NaiveDate)> = BTreeSet::new();

    for agg in camera_aggs {
        let key = (agg.ma_nv.clone(), agg.work_date);
        keys.insert(key.clone());
        cam_map.insert(key, agg);
    }

    let mut form_map: HashMap<(String, NaiveDate), Vec<&FormFillRecord>> = HashMap::new();
    for form in &forms {
        let start = form.from_date.date().max(from_date);
        let end = form.to_date.date().min(to_date);
        let mut cur = start;
        while cur <= end {
            let key = (form.ma_nv.clone(), cur);
            form_map.entry(key).or_default().push(form);
            match cur.succ_opt() {
                Some(next) => cur = next,
                None => break,
            }
        }
    }

    let mut upserted_rows = 0usize;
    for key in keys {
        let cam = cam_map.get(&key);
        let day_forms = form_map.get(&key).map(Vec::as_slice).unwrap_or(&[]);
        let row = calculate_daily_attendance(&key.0, key.1, cam, day_forms, schedule);
        db::upsert_cham_cong(chamcong_pool, &row).await?;
        upserted_rows += 1;
    }

    info!(
        %from_date,
        %to_date,
        camera_records = cam_map.len(),
        form_records = forms.len(),
        upserted_rows,
        "Completed attendance sync"
    );

    Ok(SyncResult {
        from_date,
        to_date,
        camera_records: cam_map.len(),
        form_records: forms.len(),
        upserted_rows,
    })
}
