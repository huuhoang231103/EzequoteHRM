use anyhow::Result;
use chrono::NaiveDateTime;
use tiberius::{Query, Row};

use crate::db::MssqlPool;
use crate::models::hrm_extras::*;

fn get_str(row: &Row, col: &str) -> Option<String> {
    row.try_get::<&str, _>(col)
        .ok()
        .flatten()
        .map(|s| s.to_string())
}

fn get_dt_str(row: &Row, col: &str) -> String {
    row.try_get::<NaiveDateTime, _>(col)
        .ok()
        .flatten()
        .map(|dt| dt.format("%Y-%m-%d %H:%M:%S").to_string())
        .unwrap_or_default()
}

// ==================== NOTIFICATIONS ====================

pub async fn get_notifications_summary(pool: &MssqlPool) -> Result<HrmNotificationsSummary> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT
            (SELECT COUNT(*) FROM dbo.tblHrmLeaveRequests WHERE status = 'Pending') AS pending_leaves,
            (SELECT COUNT(*) FROM dbo.tblHrmContracts
             WHERE status = 'Active'
               AND end_date IS NOT NULL
               AND end_date >= CAST(GETDATE() AS DATE)
               AND end_date <= DATEADD(DAY, 30, CAST(GETDATE() AS DATE))) AS expiring_contracts
    "#;
    let row = conn.simple_query(sql).await?.into_row().await?;
    let (pending_leaves, expiring_contracts) = match row {
        Some(r) => (
            r.get::<i32, _>("pending_leaves").unwrap_or(0),
            r.get::<i32, _>("expiring_contracts").unwrap_or(0),
        ),
        None => (0, 0),
    };
    Ok(HrmNotificationsSummary {
        pending_leave_requests: pending_leaves,
        expiring_contracts_30d: expiring_contracts,
        total_alerts: pending_leaves + expiring_contracts,
    })
}

// ==================== LEAVE BALANCES ====================

pub async fn list_leave_balances(
    pool: &MssqlPool,
    year: i32,
    ma_nv: Option<&str>,
) -> Result<Vec<HrmLeaveBalance>> {
    let mut conn = pool.get().await?;
    let mut q = Query::new(
        r#"
        SELECT
            b.id,
            b.ma_nv,
            b.year,
            b.entitled_days,
            b.carried_over_days,
            b.used_days + ISNULL((
                SELECT SUM(r.days_or_hours)
                FROM dbo.tblHrmLeaveRequests r
                WHERE UPPER(r.ma_nv) = UPPER(b.ma_nv)
                  AND r.status = 'Approved'
                  AND r.request_type = 'AnnualLeave'
                  AND YEAR(r.from_date) = b.year
            ), 0) AS total_used,
            b.notes,
            b.updated_at
        FROM dbo.tblHrmLeaveBalances b
        WHERE b.year = @P1
          AND (@P2 IS NULL OR UPPER(b.ma_nv) = UPPER(@P2))
        ORDER BY b.ma_nv ASC
        "#,
    );
    q.bind(year);
    q.bind(ma_nv);
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows
        .into_iter()
        .map(|r| {
            let entitled = r.try_get::<f64, _>("entitled_days").ok().flatten().unwrap_or(12.0);
            let carried = r.try_get::<f64, _>("carried_over_days").ok().flatten().unwrap_or(0.0);
            let used = r.try_get::<f64, _>("total_used").ok().flatten().unwrap_or(0.0);
            HrmLeaveBalance {
                id: r.get::<i32, _>("id").unwrap_or(0),
                ma_nv: get_str(&r, "ma_nv").unwrap_or_default(),
                year: r.get::<i32, _>("year").unwrap_or(year),
                entitled_days: entitled,
                carried_over_days: carried,
                used_days: used,
                remaining_days: ((entitled + carried - used) * 100.0).round() / 100.0,
                notes: get_str(&r, "notes"),
                updated_at: get_dt_str(&r, "updated_at"),
            }
        })
        .collect())
}

pub async fn upsert_leave_balance(
    pool: &MssqlPool,
    req: &UpsertLeaveBalanceRequest,
) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new(
        r#"
        IF EXISTS (SELECT 1 FROM dbo.tblHrmLeaveBalances WHERE UPPER(ma_nv) = UPPER(@P1) AND year = @P2)
            UPDATE dbo.tblHrmLeaveBalances SET
                entitled_days = @P3,
                carried_over_days = @P4,
                used_days = @P5,
                notes = @P6,
                updated_at = SYSUTCDATETIME()
            WHERE UPPER(ma_nv) = UPPER(@P1) AND year = @P2;
        ELSE
            INSERT INTO dbo.tblHrmLeaveBalances (ma_nv, year, entitled_days, carried_over_days, used_days, notes)
            VALUES (@P1, @P2, @P3, @P4, @P5, @P6);
        "#,
    );
    q.bind(req.ma_nv.trim());
    q.bind(req.year);
    q.bind(req.entitled_days);
    q.bind(req.carried_over_days.unwrap_or(0.0));
    q.bind(req.used_days.unwrap_or(0.0));
    q.bind(req.notes.as_deref());
    q.execute(&mut conn).await?;
    Ok(())
}

// ==================== ATTACHMENTS ====================

pub async fn list_attachments(
    pool: &MssqlPool,
    entity_type: Option<&str>,
    entity_id: Option<&str>,
) -> Result<Vec<HrmAttachmentMeta>> {
    let mut conn = pool.get().await?;
    let mut q = Query::new(
        r#"
        SELECT id, entity_type, entity_id, file_name, mime_type, file_size, uploaded_by, created_at
        FROM dbo.tblHrmAttachments
        WHERE (@P1 IS NULL OR entity_type = @P1)
          AND (@P2 IS NULL OR UPPER(entity_id) = UPPER(@P2))
        ORDER BY id DESC
        "#,
    );
    q.bind(entity_type);
    q.bind(entity_id);
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows
        .into_iter()
        .map(|r| HrmAttachmentMeta {
            id: r.get::<i32, _>("id").unwrap_or(0),
            entity_type: get_str(&r, "entity_type").unwrap_or_default(),
            entity_id: get_str(&r, "entity_id").unwrap_or_default(),
            file_name: get_str(&r, "file_name").unwrap_or_default(),
            mime_type: get_str(&r, "mime_type").unwrap_or_else(|| "application/octet-stream".into()),
            file_size: r.get::<i64, _>("file_size").unwrap_or(0),
            uploaded_by: get_str(&r, "uploaded_by"),
            created_at: get_dt_str(&r, "created_at"),
        })
        .collect())
}

pub async fn insert_attachment(
    pool: &MssqlPool,
    entity_type: &str,
    entity_id: &str,
    file_name: &str,
    stored_path: &str,
    mime_type: &str,
    file_size: i64,
    uploaded_by: Option<&str>,
) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new(
        "INSERT INTO dbo.tblHrmAttachments (entity_type, entity_id, file_name, stored_path, mime_type, file_size, uploaded_by)
         VALUES (@P1, @P2, @P3, @P4, @P5, @P6, @P7)",
    );
    q.bind(entity_type);
    q.bind(entity_id);
    q.bind(file_name);
    q.bind(stored_path);
    q.bind(mime_type);
    q.bind(file_size);
    q.bind(uploaded_by);
    q.execute(&mut conn).await?;
    Ok(())
}

pub async fn get_attachment_file(pool: &MssqlPool, id: i32) -> Result<Option<(String, String, String)>> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("SELECT file_name, stored_path, mime_type FROM dbo.tblHrmAttachments WHERE id = @P1");
    q.bind(id);
    let row = q.query(&mut conn).await?.into_row().await?;
    Ok(row.map(|r| {
        (
            get_str(&r, "file_name").unwrap_or_else(|| "file".into()),
            get_str(&r, "stored_path").unwrap_or_default(),
            get_str(&r, "mime_type").unwrap_or_else(|| "application/octet-stream".into()),
        )
    }))
}

pub async fn delete_attachment(pool: &MssqlPool, id: i32) -> Result<Option<String>> {
    let mut conn = pool.get().await?;
    let mut q1 = Query::new("SELECT stored_path FROM dbo.tblHrmAttachments WHERE id = @P1");
    q1.bind(id);
    let path = q1
        .query(&mut conn)
        .await?
        .into_row()
        .await?
        .and_then(|r| get_str(&r, "stored_path"));

    let mut q2 = Query::new("DELETE FROM dbo.tblHrmAttachments WHERE id = @P1");
    q2.bind(id);
    q2.execute(&mut conn).await?;
    Ok(path)
}

// ==================== AUDIT LOGS ====================

pub async fn list_audit_logs(
    pool: &MssqlPool,
    entity_type: Option<&str>,
    limit: i32,
) -> Result<Vec<HrmAuditLog>> {
    let mut conn = pool.get().await?;
    let top = limit.clamp(10, 500);
    let sql = format!(
        "SELECT TOP ({top}) id, actor_ma_nv, actor_name, action, entity_type, entity_id, summary, created_at
         FROM dbo.tblHrmAuditLogs
         WHERE (@P1 IS NULL OR entity_type = @P1)
         ORDER BY id DESC"
    );
    let mut q = Query::new(sql);
    q.bind(entity_type);
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows
        .into_iter()
        .map(|r| HrmAuditLog {
            id: r.get::<i32, _>("id").unwrap_or(0),
            actor_ma_nv: get_str(&r, "actor_ma_nv"),
            actor_name: get_str(&r, "actor_name"),
            action: get_str(&r, "action").unwrap_or_default(),
            entity_type: get_str(&r, "entity_type").unwrap_or_default(),
            entity_id: get_str(&r, "entity_id"),
            summary: get_str(&r, "summary").unwrap_or_default(),
            created_at: get_dt_str(&r, "created_at"),
        })
        .collect())
}

pub async fn insert_audit_log(
    pool: &MssqlPool,
    actor_ma_nv: Option<&str>,
    actor_name: Option<&str>,
    action: &str,
    entity_type: &str,
    entity_id: Option<&str>,
    summary: &str,
) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new(
        "INSERT INTO dbo.tblHrmAuditLogs (actor_ma_nv, actor_name, action, entity_type, entity_id, summary)
         VALUES (@P1, @P2, @P3, @P4, @P5, @P6)",
    );
    q.bind(actor_ma_nv);
    q.bind(actor_name);
    q.bind(action);
    q.bind(entity_type);
    q.bind(entity_id);
    q.bind(summary);
    q.execute(&mut conn).await?;
    Ok(())
}
