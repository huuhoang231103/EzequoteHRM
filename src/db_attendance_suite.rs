use anyhow::Result;
use chrono::{NaiveDate, NaiveDateTime};
use tiberius::{Query, Row};

use crate::db::MssqlPool;
use crate::models::attendance_suite::*;

fn get_str(row: &Row, col: &str) -> Option<String> {
    row.try_get::<&str, _>(col)
        .ok()
        .flatten()
        .map(|s| s.to_string())
}

fn get_date_str(row: &Row, col: &str) -> Option<String> {
    row.try_get::<NaiveDate, _>(col)
        .ok()
        .flatten()
        .map(|d| d.format("%Y-%m-%d").to_string())
}

fn get_dt_str(row: &Row, col: &str) -> String {
    row.try_get::<NaiveDateTime, _>(col)
        .ok()
        .flatten()
        .map(|dt| dt.format("%Y-%m-%d %H:%M:%S").to_string())
        .unwrap_or_default()
}


// ==================== SHIFTS ====================

pub async fn list_shifts(pool: &MssqlPool) -> Result<Vec<HrmShift>> {
    let mut conn = pool.get().await?;
    let sql = "SELECT id, code, name, start_time, end_time, break_minutes, work_days, color, is_default, created_at
               FROM dbo.tblHrmShifts ORDER BY is_default DESC, id ASC";
    let rows = conn.simple_query(sql).await?.into_first_result().await?;
    Ok(rows
        .into_iter()
        .map(|r| HrmShift {
            id: r.get::<i32, _>("id").unwrap_or(0),
            code: get_str(&r, "code").unwrap_or_default(),
            name: get_str(&r, "name").unwrap_or_default(),
            start_time: get_str(&r, "start_time").unwrap_or_default(),
            end_time: get_str(&r, "end_time").unwrap_or_default(),
            break_minutes: r.get::<i32, _>("break_minutes").unwrap_or(0),
            work_days: get_str(&r, "work_days").unwrap_or_else(|| "Mon,Tue,Wed,Thu,Fri".into()),
            color: get_str(&r, "color").unwrap_or_else(|| "#2F5BFF".into()),
            is_default: r.get::<bool, _>("is_default").unwrap_or(false),
            created_at: get_dt_str(&r, "created_at"),
        })
        .collect())
}

pub async fn create_shift(pool: &MssqlPool, req: &CreateShiftRequest) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new(
        "INSERT INTO dbo.tblHrmShifts (code, name, start_time, end_time, break_minutes, work_days, color, is_default)
         VALUES (@P1, @P2, @P3, @P4, @P5, @P6, @P7, @P8)",
    );
    q.bind(req.code.trim());
    q.bind(req.name.trim());
    q.bind(req.start_time.trim());
    q.bind(req.end_time.trim());
    q.bind(req.break_minutes.unwrap_or(60));
    q.bind(req.work_days.as_deref().unwrap_or("Mon,Tue,Wed,Thu,Fri"));
    q.bind(req.color.as_deref().unwrap_or("#2F5BFF"));
    q.bind(req.is_default.unwrap_or(false));
    q.execute(&mut conn).await?;
    Ok(())
}

pub async fn delete_shift(pool: &MssqlPool, id: i32) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new(
        "DELETE FROM dbo.tblHrmShiftAssignments WHERE shift_id = @P1;
         DELETE FROM dbo.tblHrmShifts WHERE id = @P1;",
    );
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

// ==================== SHIFT ASSIGNMENTS ====================

pub async fn list_shift_assignments(pool: &MssqlPool) -> Result<Vec<HrmShiftAssignment>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT a.id, a.shift_id, s.code AS shift_code, s.name AS shift_name,
               s.start_time, s.end_time, a.target_type, a.target_value,
               a.from_date, a.to_date, a.days_of_week, a.notes, a.created_at
        FROM dbo.tblHrmShiftAssignments a
        LEFT JOIN dbo.tblHrmShifts s ON s.id = a.shift_id
        ORDER BY a.from_date DESC, a.id DESC
    "#;
    let rows = conn.simple_query(sql).await?.into_first_result().await?;
    Ok(rows
        .into_iter()
        .map(|r| HrmShiftAssignment {
            id: r.get::<i32, _>("id").unwrap_or(0),
            shift_id: r.get::<i32, _>("shift_id").unwrap_or(0),
            shift_code: get_str(&r, "shift_code"),
            shift_name: get_str(&r, "shift_name"),
            start_time: get_str(&r, "start_time"),
            end_time: get_str(&r, "end_time"),
            target_type: get_str(&r, "target_type").unwrap_or_else(|| "Employee".into()),
            target_value: get_str(&r, "target_value").unwrap_or_default(),
            from_date: get_date_str(&r, "from_date").unwrap_or_default(),
            to_date: get_date_str(&r, "to_date").unwrap_or_default(),
            days_of_week: get_str(&r, "days_of_week").unwrap_or_default(),
            notes: get_str(&r, "notes"),
            created_at: get_dt_str(&r, "created_at"),
        })
        .collect())
}

pub async fn create_shift_assignment(
    pool: &MssqlPool,
    req: &CreateShiftAssignmentRequest,
) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new(
        "INSERT INTO dbo.tblHrmShiftAssignments (shift_id, target_type, target_value, from_date, to_date, days_of_week, notes)
         VALUES (@P1, @P2, @P3, CAST(@P4 AS DATE), CAST(@P5 AS DATE), @P6, @P7)",
    );
    q.bind(req.shift_id);
    q.bind(req.target_type.trim());
    q.bind(req.target_value.trim());
    q.bind(req.from_date.trim());
    q.bind(req.to_date.trim());
    q.bind(req.days_of_week.trim());
    q.bind(req.notes.as_deref());
    q.execute(&mut conn).await?;
    Ok(())
}

pub async fn delete_shift_assignment(pool: &MssqlPool, id: i32) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("DELETE FROM dbo.tblHrmShiftAssignments WHERE id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

// ==================== LEAVE REQUESTS ====================

pub async fn list_leave_requests(
    pool: &MssqlPool,
    ma_nv: Option<&str>,
    status: Option<&str>,
) -> Result<Vec<HrmLeaveRequest>> {
    let mut conn = pool.get().await?;
    let mut q = Query::new(
        "SELECT id, ma_nv, employee_name, department, request_type, from_date, to_date,
                session, days_or_hours, reason, status, approver_ma_nv, approver_note, approved_at, created_at
         FROM dbo.tblHrmLeaveRequests
         WHERE (@P1 IS NULL OR UPPER(ma_nv) = UPPER(@P1))
           AND (@P2 IS NULL OR status = @P2)
         ORDER BY CASE status WHEN 'Pending' THEN 1 WHEN 'Approved' THEN 2 ELSE 3 END, id DESC",
    );
    q.bind(ma_nv);
    q.bind(status);
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows
        .into_iter()
        .map(|r| HrmLeaveRequest {
            id: r.get::<i32, _>("id").unwrap_or(0),
            ma_nv: get_str(&r, "ma_nv").unwrap_or_default(),
            employee_name: get_str(&r, "employee_name"),
            department: get_str(&r, "department"),
            request_type: get_str(&r, "request_type").unwrap_or_default(),
            from_date: get_date_str(&r, "from_date").unwrap_or_default(),
            to_date: get_date_str(&r, "to_date").unwrap_or_default(),
            session: get_str(&r, "session").unwrap_or_else(|| "FullDay".into()),
            days_or_hours: r.try_get::<f64, _>("days_or_hours").ok().flatten().unwrap_or(1.0),
            reason: get_str(&r, "reason"),
            status: get_str(&r, "status").unwrap_or_else(|| "Pending".into()),
            approver_ma_nv: get_str(&r, "approver_ma_nv"),
            approver_note: get_str(&r, "approver_note"),
            approved_at: r
                .try_get::<NaiveDateTime, _>("approved_at")
                .ok()
                .flatten()
                .map(|dt| dt.format("%Y-%m-%d %H:%M:%S").to_string()),
            created_at: get_dt_str(&r, "created_at"),
        })
        .collect())
}

pub async fn create_leave_request(
    pool: &MssqlPool,
    ma_nv: &str,
    employee_name: Option<&str>,
    department: Option<&str>,
    req: &CreateLeaveRequestPayload,
) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new(
        "INSERT INTO dbo.tblHrmLeaveRequests
            (ma_nv, employee_name, department, request_type, from_date, to_date, session, days_or_hours, reason, status)
         VALUES (@P1, @P2, @P3, @P4, CAST(@P5 AS DATE), CAST(@P6 AS DATE), @P7, @P8, @P9, 'Pending')",
    );
    q.bind(ma_nv);
    q.bind(employee_name);
    q.bind(department);
    q.bind(req.request_type.trim());
    q.bind(req.from_date.trim());
    q.bind(req.to_date.trim());
    q.bind(req.session.as_deref().unwrap_or("FullDay"));
    q.bind(req.days_or_hours.unwrap_or(1.0));
    q.bind(req.reason.as_deref());
    q.execute(&mut conn).await?;
    Ok(())
}

pub async fn review_leave_request(
    pool: &MssqlPool,
    id: i32,
    status: &str,
    approver_ma_nv: Option<&str>,
    approver_note: Option<&str>,
) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new(
        "UPDATE dbo.tblHrmLeaveRequests SET
            status = @P2,
            approver_ma_nv = @P3,
            approver_note = @P4,
            approved_at = SYSUTCDATETIME()
         WHERE id = @P1",
    );
    q.bind(id);
    q.bind(status);
    q.bind(approver_ma_nv);
    q.bind(approver_note);
    q.execute(&mut conn).await?;
    Ok(())
}

pub async fn get_leave_request_meta(pool: &MssqlPool, id: i32) -> Result<Option<(String, String)>> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("SELECT ma_nv, status FROM dbo.tblHrmLeaveRequests WHERE id = @P1");
    q.bind(id);
    let row = q.query(&mut conn).await?.into_row().await?;
    Ok(row.map(|r| {
        (
            get_str(&r, "ma_nv").unwrap_or_default(),
            get_str(&r, "status").unwrap_or_default(),
        )
    }))
}

pub async fn delete_leave_request(pool: &MssqlPool, id: i32) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("DELETE FROM dbo.tblHrmLeaveRequests WHERE id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

