use anyhow::Result;
use tiberius::{Query, Row};

use crate::db::MssqlPool;
use crate::models::hrm_suite::{
    CreateAssetRequest, CreateContractRequest, CreateJobOpeningRequest, CreateKpiGoalRequest,
    CreateLifecycleTaskRequest, CreateTrainingRequest, HrmAsset, HrmCandidate, HrmContract,
    HrmJobOpening, HrmKpiGoal, HrmLifecycleTask, HrmSuiteOverview, HrmTraining,
    UpdateAssetRequest, UpdateContractRequest, UpdateJobOpeningRequest, UpdateKpiGoalRequest,
    UpdateLifecycleTaskRequest, UpdateTrainingRequest, UpsertCandidateRequest,
};

fn trim_opt(s: Option<&str>) -> Option<&str> {
    s.map(str::trim).filter(|v| !v.is_empty())
}

fn col_str(row: &Row, name: &str) -> String {
    row.get::<&str, _>(name)
        .unwrap_or_default()
        .trim()
        .to_string()
}

fn col_opt_str(row: &Row, name: &str) -> Option<String> {
    row.get::<&str, _>(name)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

pub async fn fetch_overview(pool: &MssqlPool) -> Result<HrmSuiteOverview> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT
            (SELECT COUNT(*) FROM dbo.tblHrmContracts WHERE status IN ('Active','Expiring') AND end_date IS NOT NULL AND end_date BETWEEN CAST(GETDATE() AS DATE) AND DATEADD(DAY, 30, CAST(GETDATE() AS DATE))) AS expiring_30d,
            (SELECT COUNT(*) FROM dbo.tblHrmContracts WHERE status <> 'Terminated' AND end_date IS NOT NULL AND end_date < CAST(GETDATE() AS DATE)) AS expired_contracts,
            (SELECT COUNT(*) FROM dbo.tblHrmLifecycleTasks WHERE is_done = 0) AS open_lifecycle_tasks,
            (SELECT COUNT(*) FROM dbo.tblHrmJobs WHERE status = 'Open') AS open_jobs,
            (SELECT COUNT(*) FROM dbo.tblHrmCandidates WHERE stage NOT IN ('Hired','Rejected')) AS active_candidates,
            (SELECT COUNT(*) FROM dbo.tblHrmCandidates WHERE stage = 'Interview') AS interview_candidates,
            (SELECT COUNT(*) FROM dbo.tblHrmKpiGoals WHERE status = 'InReview') AS kpi_pending_review,
            (SELECT AVG(CAST(manager_score AS FLOAT)) FROM dbo.tblHrmKpiGoals WHERE manager_score IS NOT NULL) AS kpi_avg_score,
            (SELECT COUNT(*) FROM dbo.tblHrmAssets WHERE assigned_ma_nv IS NOT NULL AND LTRIM(RTRIM(assigned_ma_nv)) <> '') AS assigned_assets,
            (SELECT COUNT(*) FROM dbo.tblHrmTrainings WHERE status IN ('Planned','Ongoing')) AS ongoing_trainings;
    "#;
    let stream = Query::new(sql).query(&mut conn).await?;
    let rows = stream.into_first_result().await?;
    Ok(match rows.into_iter().next() {
        Some(row) => HrmSuiteOverview {
            contracts_expiring_30d: row.get::<i32, _>("expiring_30d").unwrap_or(0) as i64,
            contracts_expired: row.get::<i32, _>("expired_contracts").unwrap_or(0) as i64,
            open_lifecycle_tasks: row.get::<i32, _>("open_lifecycle_tasks").unwrap_or(0) as i64,
            open_jobs: row.get::<i32, _>("open_jobs").unwrap_or(0) as i64,
            active_candidates: row.get::<i32, _>("active_candidates").unwrap_or(0) as i64,
            interview_candidates: row.get::<i32, _>("interview_candidates").unwrap_or(0) as i64,
            kpi_pending_review: row.get::<i32, _>("kpi_pending_review").unwrap_or(0) as i64,
            kpi_avg_score: row.get::<f64, _>("kpi_avg_score"),
            assigned_assets: row.get::<i32, _>("assigned_assets").unwrap_or(0) as i64,
            ongoing_trainings: row.get::<i32, _>("ongoing_trainings").unwrap_or(0) as i64,
        },
        None => HrmSuiteOverview {
            contracts_expiring_30d: 0,
            contracts_expired: 0,
            open_lifecycle_tasks: 0,
            open_jobs: 0,
            active_candidates: 0,
            interview_candidates: 0,
            kpi_pending_review: 0,
            kpi_avg_score: None,
            assigned_assets: 0,
            ongoing_trainings: 0,
        },
    })
}

// ---------- Contracts ----------

fn map_contract(r: &Row) -> HrmContract {
    HrmContract {
        id: r.get::<i32, _>("id").unwrap_or(0),
        ma_nv: col_str(r, "ma_nv"),
        contract_no: col_str(r, "contract_no"),
        contract_type: col_str(r, "contract_type"),
        start_date: col_str(r, "start_date"),
        end_date: col_opt_str(r, "end_date"),
        job_title: col_opt_str(r, "job_title"),
        department: col_opt_str(r, "department"),
        work_location: col_opt_str(r, "work_location"),
        status: col_str(r, "status"),
        notes: col_opt_str(r, "notes"),
        created_at: col_str(r, "created_at"),
    }
}

pub async fn list_contracts(pool: &MssqlPool, ma_nv: Option<&str>) -> Result<Vec<HrmContract>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT id, ma_nv, contract_no, contract_type,
               CONVERT(VARCHAR(10), start_date, 23) AS start_date,
               CONVERT(VARCHAR(10), end_date, 23) AS end_date,
               job_title, department, work_location, status, notes,
               CONVERT(VARCHAR(19), created_at, 120) AS created_at
        FROM dbo.tblHrmContracts
        WHERE (@P1 IS NULL OR ma_nv = @P1)
        ORDER BY id DESC
    "#;
    let mut q = Query::new(sql);
    q.bind(trim_opt(ma_nv));
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.iter().map(map_contract).collect())
}

pub async fn create_contract(pool: &MssqlPool, req: &CreateContractRequest) -> Result<i32> {
    let mut conn = pool.get().await?;
    let sql = r#"
        INSERT INTO dbo.tblHrmContracts
            (ma_nv, contract_no, contract_type, start_date, end_date, job_title, department, work_location, status, notes)
        OUTPUT INSERTED.id
        VALUES (@P1, @P2, @P3, CAST(@P4 AS DATE), TRY_CAST(@P5 AS DATE), @P6, @P7, @P8, @P9, @P10)
    "#;
    let mut q = Query::new(sql);
    q.bind(req.ma_nv.trim());
    q.bind(req.contract_no.trim());
    q.bind(req.contract_type.trim());
    q.bind(req.start_date.trim());
    q.bind(trim_opt(req.end_date.as_deref()));
    q.bind(trim_opt(req.job_title.as_deref()));
    q.bind(trim_opt(req.department.as_deref()));
    q.bind(trim_opt(req.work_location.as_deref()));
    q.bind(trim_opt(req.status.as_deref()).unwrap_or("Active"));
    q.bind(trim_opt(req.notes.as_deref()));
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.first().and_then(|r| r.get::<i32, _>("id")).unwrap_or(0))
}

pub async fn update_contract(pool: &MssqlPool, id: i32, req: &UpdateContractRequest) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmContracts
        SET contract_no = COALESCE(@P2, contract_no),
            contract_type = COALESCE(@P3, contract_type),
            start_date = COALESCE(TRY_CAST(@P4 AS DATE), start_date),
            end_date = COALESCE(TRY_CAST(@P5 AS DATE), end_date),
            job_title = COALESCE(@P6, job_title),
            department = COALESCE(@P7, department),
            work_location = COALESCE(@P8, work_location),
            status = COALESCE(@P9, status),
            notes = COALESCE(@P10, notes)
        WHERE id = @P1
    "#;
    let mut q = Query::new(sql);
    q.bind(id);
    q.bind(trim_opt(req.contract_no.as_deref()));
    q.bind(trim_opt(req.contract_type.as_deref()));
    q.bind(trim_opt(req.start_date.as_deref()));
    q.bind(trim_opt(req.end_date.as_deref()));
    q.bind(trim_opt(req.job_title.as_deref()));
    q.bind(trim_opt(req.department.as_deref()));
    q.bind(trim_opt(req.work_location.as_deref()));
    q.bind(trim_opt(req.status.as_deref()));
    q.bind(trim_opt(req.notes.as_deref()));
    q.execute(&mut conn).await?;
    Ok(())
}

pub async fn delete_contract(pool: &MssqlPool, id: i32) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("DELETE FROM dbo.tblHrmContracts WHERE id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

// ---------- Lifecycle Tasks ----------

fn map_lifecycle(r: &Row) -> HrmLifecycleTask {
    HrmLifecycleTask {
        id: r.get::<i32, _>("id").unwrap_or(0),
        ma_nv: col_str(r, "ma_nv"),
        flow_type: col_str(r, "flow_type"),
        title: col_str(r, "title"),
        category: col_str(r, "category"),
        due_date: col_opt_str(r, "due_date"),
        assignee: col_opt_str(r, "assignee"),
        is_done: r.get::<bool, _>("is_done").unwrap_or(false),
        completed_at: col_opt_str(r, "completed_at"),
        created_at: col_str(r, "created_at"),
    }
}

pub async fn list_lifecycle_tasks(
    pool: &MssqlPool,
    ma_nv: Option<&str>,
) -> Result<Vec<HrmLifecycleTask>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT id, ma_nv, flow_type, title, category,
               CONVERT(VARCHAR(10), due_date, 23) AS due_date,
               assignee, is_done,
               CONVERT(VARCHAR(19), completed_at, 120) AS completed_at,
               CONVERT(VARCHAR(19), created_at, 120) AS created_at
        FROM dbo.tblHrmLifecycleTasks
        WHERE (@P1 IS NULL OR ma_nv = @P1)
        ORDER BY is_done ASC, id DESC
    "#;
    let mut q = Query::new(sql);
    q.bind(trim_opt(ma_nv));
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.iter().map(map_lifecycle).collect())
}

pub async fn create_lifecycle_task(
    pool: &MssqlPool,
    req: &CreateLifecycleTaskRequest,
) -> Result<i32> {
    let mut conn = pool.get().await?;
    let sql = r#"
        INSERT INTO dbo.tblHrmLifecycleTasks (ma_nv, flow_type, title, category, due_date, assignee)
        OUTPUT INSERTED.id
        VALUES (@P1, @P2, @P3, @P4, TRY_CAST(@P5 AS DATE), @P6)
    "#;
    let mut q = Query::new(sql);
    q.bind(req.ma_nv.trim());
    q.bind(req.flow_type.trim());
    q.bind(req.title.trim());
    q.bind(trim_opt(req.category.as_deref()).unwrap_or("HR"));
    q.bind(trim_opt(req.due_date.as_deref()));
    q.bind(trim_opt(req.assignee.as_deref()));
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.first().and_then(|r| r.get::<i32, _>("id")).unwrap_or(0))
}

pub async fn update_lifecycle_task(
    pool: &MssqlPool,
    id: i32,
    req: &UpdateLifecycleTaskRequest,
) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmLifecycleTasks
        SET is_done = COALESCE(@P2, is_done),
            completed_at = CASE
                WHEN @P2 = 1 THEN SYSUTCDATETIME()
                WHEN @P2 = 0 THEN NULL
                ELSE completed_at
            END,
            title = COALESCE(@P3, title),
            category = COALESCE(@P4, category),
            due_date = COALESCE(TRY_CAST(@P5 AS DATE), due_date),
            assignee = COALESCE(@P6, assignee)
        WHERE id = @P1
    "#;
    let mut q = Query::new(sql);
    q.bind(id);
    q.bind(req.is_done);
    q.bind(trim_opt(req.title.as_deref()));
    q.bind(trim_opt(req.category.as_deref()));
    q.bind(trim_opt(req.due_date.as_deref()));
    q.bind(trim_opt(req.assignee.as_deref()));
    q.execute(&mut conn).await?;
    Ok(())
}

pub async fn delete_lifecycle_task(pool: &MssqlPool, id: i32) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("DELETE FROM dbo.tblHrmLifecycleTasks WHERE id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

// ---------- Recruitment: Jobs & Candidates ----------

fn map_job(r: &Row) -> HrmJobOpening {
    HrmJobOpening {
        id: r.get::<i32, _>("id").unwrap_or(0),
        title: col_str(r, "title"),
        department: col_opt_str(r, "department"),
        office: col_opt_str(r, "office"),
        employment_type: col_str(r, "employment_type"),
        headcount: r.get::<i32, _>("headcount").unwrap_or(1),
        priority: col_str(r, "priority"),
        status: col_str(r, "status"),
        description: col_opt_str(r, "description"),
        candidate_count: r.get::<i32, _>("candidate_count").unwrap_or(0) as i64,
        created_at: col_str(r, "created_at"),
    }
}

pub async fn list_jobs(pool: &MssqlPool) -> Result<Vec<HrmJobOpening>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT j.id, j.title, j.department, j.office, j.employment_type, j.headcount,
               j.priority, j.status, j.description,
               (SELECT COUNT(*) FROM dbo.tblHrmCandidates c WHERE c.job_id = j.id) AS candidate_count,
               CONVERT(VARCHAR(19), j.created_at, 120) AS created_at
        FROM dbo.tblHrmJobs j
        ORDER BY j.id DESC
    "#;
    let rows = Query::new(sql)
        .query(&mut conn)
        .await?
        .into_first_result()
        .await?;
    Ok(rows.iter().map(map_job).collect())
}

pub async fn create_job(pool: &MssqlPool, req: &CreateJobOpeningRequest) -> Result<i32> {
    let mut conn = pool.get().await?;
    let sql = r#"
        INSERT INTO dbo.tblHrmJobs (title, department, office, employment_type, headcount, priority, status, description)
        OUTPUT INSERTED.id
        VALUES (@P1, @P2, @P3, @P4, @P5, @P6, @P7, @P8)
    "#;
    let mut q = Query::new(sql);
    q.bind(req.title.trim());
    q.bind(trim_opt(req.department.as_deref()));
    q.bind(trim_opt(req.office.as_deref()));
    q.bind(trim_opt(req.employment_type.as_deref()).unwrap_or("Full-time"));
    q.bind(req.headcount.unwrap_or(1).max(1));
    q.bind(trim_opt(req.priority.as_deref()).unwrap_or("Normal"));
    q.bind(trim_opt(req.status.as_deref()).unwrap_or("Open"));
    q.bind(trim_opt(req.description.as_deref()));
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.first().and_then(|r| r.get::<i32, _>("id")).unwrap_or(0))
}

pub async fn update_job(pool: &MssqlPool, id: i32, req: &UpdateJobOpeningRequest) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmJobs
        SET title = COALESCE(@P2, title),
            department = COALESCE(@P3, department),
            office = COALESCE(@P4, office),
            employment_type = COALESCE(@P5, employment_type),
            headcount = COALESCE(@P6, headcount),
            priority = COALESCE(@P7, priority),
            status = COALESCE(@P8, status),
            description = COALESCE(@P9, description)
        WHERE id = @P1
    "#;
    let mut q = Query::new(sql);
    q.bind(id);
    q.bind(trim_opt(req.title.as_deref()));
    q.bind(trim_opt(req.department.as_deref()));
    q.bind(trim_opt(req.office.as_deref()));
    q.bind(trim_opt(req.employment_type.as_deref()));
    q.bind(req.headcount.map(|h| h.max(1)));
    q.bind(trim_opt(req.priority.as_deref()));
    q.bind(trim_opt(req.status.as_deref()));
    q.bind(trim_opt(req.description.as_deref()));
    q.execute(&mut conn).await?;
    Ok(())
}

pub async fn delete_job(pool: &MssqlPool, id: i32) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("DELETE FROM dbo.tblHrmCandidates WHERE job_id = @P1; DELETE FROM dbo.tblHrmJobs WHERE id = @P1;");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

fn map_candidate(r: &Row) -> HrmCandidate {
    HrmCandidate {
        id: r.get::<i32, _>("id").unwrap_or(0),
        job_id: r.get::<i32, _>("job_id").unwrap_or(0),
        job_title: col_opt_str(r, "job_title"),
        full_name: col_str(r, "full_name"),
        email: col_opt_str(r, "email"),
        phone: col_opt_str(r, "phone"),
        source: col_opt_str(r, "source"),
        stage: col_str(r, "stage"),
        rating: r.get::<i32, _>("rating").unwrap_or(3),
        interview_date: col_opt_str(r, "interview_date"),
        notes: col_opt_str(r, "notes"),
        hired_ma_nv: col_opt_str(r, "hired_ma_nv"),
        created_at: col_str(r, "created_at"),
    }
}

pub async fn list_candidates(pool: &MssqlPool, job_id: Option<i32>) -> Result<Vec<HrmCandidate>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT c.id, c.job_id, j.title AS job_title, c.full_name, c.email, c.phone,
               c.source, c.stage, c.rating,
               CONVERT(VARCHAR(10), c.interview_date, 23) AS interview_date,
               c.notes, c.hired_ma_nv,
               CONVERT(VARCHAR(19), c.created_at, 120) AS created_at
        FROM dbo.tblHrmCandidates c
        LEFT JOIN dbo.tblHrmJobs j ON j.id = c.job_id
        WHERE (@P1 IS NULL OR c.job_id = @P1)
        ORDER BY c.id DESC
    "#;
    let mut q = Query::new(sql);
    q.bind(job_id);
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.iter().map(map_candidate).collect())
}

pub async fn create_candidate(pool: &MssqlPool, req: &UpsertCandidateRequest) -> Result<i32> {
    let mut conn = pool.get().await?;
    let sql = r#"
        INSERT INTO dbo.tblHrmCandidates
            (job_id, full_name, email, phone, source, stage, rating, interview_date, notes, hired_ma_nv)
        OUTPUT INSERTED.id
        VALUES (@P1, @P2, @P3, @P4, @P5, @P6, @P7, TRY_CAST(@P8 AS DATE), @P9, @P10)
    "#;
    let mut q = Query::new(sql);
    q.bind(req.job_id.unwrap_or(0));
    q.bind(req.full_name.as_deref().unwrap_or("").trim());
    q.bind(trim_opt(req.email.as_deref()));
    q.bind(trim_opt(req.phone.as_deref()));
    q.bind(trim_opt(req.source.as_deref()));
    q.bind(trim_opt(req.stage.as_deref()).unwrap_or("New"));
    q.bind(req.rating.unwrap_or(3).clamp(1, 5));
    q.bind(trim_opt(req.interview_date.as_deref()));
    q.bind(trim_opt(req.notes.as_deref()));
    q.bind(trim_opt(req.hired_ma_nv.as_deref()));
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.first().and_then(|r| r.get::<i32, _>("id")).unwrap_or(0))
}

pub async fn update_candidate(
    pool: &MssqlPool,
    id: i32,
    req: &UpsertCandidateRequest,
) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmCandidates
        SET job_id = COALESCE(@P2, job_id),
            full_name = COALESCE(@P3, full_name),
            email = COALESCE(@P4, email),
            phone = COALESCE(@P5, phone),
            source = COALESCE(@P6, source),
            stage = COALESCE(@P7, stage),
            rating = COALESCE(@P8, rating),
            interview_date = COALESCE(TRY_CAST(@P9 AS DATE), interview_date),
            notes = COALESCE(@P10, notes),
            hired_ma_nv = COALESCE(@P11, hired_ma_nv)
        WHERE id = @P1
    "#;
    let mut q = Query::new(sql);
    q.bind(id);
    q.bind(req.job_id);
    q.bind(trim_opt(req.full_name.as_deref()));
    q.bind(trim_opt(req.email.as_deref()));
    q.bind(trim_opt(req.phone.as_deref()));
    q.bind(trim_opt(req.source.as_deref()));
    q.bind(trim_opt(req.stage.as_deref()));
    q.bind(req.rating.map(|r| r.clamp(1, 5)));
    q.bind(trim_opt(req.interview_date.as_deref()));
    q.bind(trim_opt(req.notes.as_deref()));
    q.bind(trim_opt(req.hired_ma_nv.as_deref()));
    q.execute(&mut conn).await?;
    Ok(())
}

pub async fn delete_candidate(pool: &MssqlPool, id: i32) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("DELETE FROM dbo.tblHrmCandidates WHERE id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

// ---------- KPI / OKR ----------

fn map_kpi(r: &Row) -> HrmKpiGoal {
    HrmKpiGoal {
        id: r.get::<i32, _>("id").unwrap_or(0),
        ma_nv: col_str(r, "ma_nv"),
        cycle: col_str(r, "cycle"),
        title: col_str(r, "title"),
        metric_target: col_opt_str(r, "metric_target"),
        weight: r.get::<i32, _>("weight").unwrap_or(25),
        self_score: r.get::<f64, _>("self_score"),
        manager_score: r.get::<f64, _>("manager_score"),
        status: col_str(r, "status"),
        self_comment: col_opt_str(r, "self_comment"),
        manager_comment: col_opt_str(r, "manager_comment"),
        created_at: col_str(r, "created_at"),
    }
}

pub async fn list_kpi_goals(
    pool: &MssqlPool,
    ma_nv: Option<&str>,
    cycle: Option<&str>,
) -> Result<Vec<HrmKpiGoal>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT id, ma_nv, cycle, title, metric_target, weight,
               CAST(self_score AS FLOAT) AS self_score,
               CAST(manager_score AS FLOAT) AS manager_score,
               status, self_comment, manager_comment,
               CONVERT(VARCHAR(19), created_at, 120) AS created_at
        FROM dbo.tblHrmKpiGoals
        WHERE (@P1 IS NULL OR ma_nv = @P1)
          AND (@P2 IS NULL OR cycle = @P2)
        ORDER BY id DESC
    "#;
    let mut q = Query::new(sql);
    q.bind(trim_opt(ma_nv));
    q.bind(trim_opt(cycle));
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.iter().map(map_kpi).collect())
}

pub async fn get_kpi_goal_owner(pool: &MssqlPool, id: i32) -> Result<Option<String>> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("SELECT ma_nv FROM dbo.tblHrmKpiGoals WHERE id = @P1");
    q.bind(id);
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.first().map(|r| col_str(r, "ma_nv")))
}

pub async fn create_kpi_goal(pool: &MssqlPool, req: &CreateKpiGoalRequest) -> Result<i32> {
    let mut conn = pool.get().await?;
    let sql = r#"
        INSERT INTO dbo.tblHrmKpiGoals (ma_nv, cycle, title, metric_target, weight, status)
        OUTPUT INSERTED.id
        VALUES (@P1, @P2, @P3, @P4, @P5, @P6)
    "#;
    let mut q = Query::new(sql);
    q.bind(req.ma_nv.trim());
    q.bind(req.cycle.trim());
    q.bind(req.title.trim());
    q.bind(trim_opt(req.metric_target.as_deref()));
    q.bind(req.weight.unwrap_or(25).clamp(1, 100));
    q.bind(trim_opt(req.status.as_deref()).unwrap_or("Draft"));
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.first().and_then(|r| r.get::<i32, _>("id")).unwrap_or(0))
}

pub async fn update_kpi_goal(pool: &MssqlPool, id: i32, req: &UpdateKpiGoalRequest) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmKpiGoals
        SET title = COALESCE(@P2, title),
            metric_target = COALESCE(@P3, metric_target),
            weight = COALESCE(@P4, weight),
            self_score = COALESCE(@P5, self_score),
            manager_score = COALESCE(@P6, manager_score),
            status = COALESCE(@P7, status),
            self_comment = COALESCE(@P8, self_comment),
            manager_comment = COALESCE(@P9, manager_comment)
        WHERE id = @P1
    "#;
    let mut q = Query::new(sql);
    q.bind(id);
    q.bind(trim_opt(req.title.as_deref()));
    q.bind(trim_opt(req.metric_target.as_deref()));
    q.bind(req.weight.map(|w| w.clamp(1, 100)));
    q.bind(req.self_score);
    q.bind(req.manager_score);
    q.bind(trim_opt(req.status.as_deref()));
    q.bind(trim_opt(req.self_comment.as_deref()));
    q.bind(trim_opt(req.manager_comment.as_deref()));
    q.execute(&mut conn).await?;
    Ok(())
}

pub async fn delete_kpi_goal(pool: &MssqlPool, id: i32) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("DELETE FROM dbo.tblHrmKpiGoals WHERE id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

// ---------- Assets ----------

fn map_asset(r: &Row) -> HrmAsset {
    HrmAsset {
        id: r.get::<i32, _>("id").unwrap_or(0),
        asset_code: col_str(r, "asset_code"),
        name: col_str(r, "name"),
        category: col_str(r, "category"),
        serial_no: col_opt_str(r, "serial_no"),
        assigned_ma_nv: col_opt_str(r, "assigned_ma_nv"),
        assigned_date: col_opt_str(r, "assigned_date"),
        condition_status: col_str(r, "condition_status"),
        notes: col_opt_str(r, "notes"),
        created_at: col_str(r, "created_at"),
    }
}

pub async fn list_assets(pool: &MssqlPool, ma_nv: Option<&str>) -> Result<Vec<HrmAsset>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT id, asset_code, name, category, serial_no, assigned_ma_nv,
               CONVERT(VARCHAR(10), assigned_date, 23) AS assigned_date,
               condition_status, notes,
               CONVERT(VARCHAR(19), created_at, 120) AS created_at
        FROM dbo.tblHrmAssets
        WHERE (@P1 IS NULL OR assigned_ma_nv = @P1)
        ORDER BY id DESC
    "#;
    let mut q = Query::new(sql);
    q.bind(trim_opt(ma_nv));
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.iter().map(map_asset).collect())
}

pub async fn create_asset(pool: &MssqlPool, req: &CreateAssetRequest) -> Result<i32> {
    let mut conn = pool.get().await?;
    let sql = r#"
        INSERT INTO dbo.tblHrmAssets
            (asset_code, name, category, serial_no, assigned_ma_nv, assigned_date, condition_status, notes)
        OUTPUT INSERTED.id
        VALUES (@P1, @P2, @P3, @P4, @P5, TRY_CAST(@P6 AS DATE), @P7, @P8)
    "#;
    let mut q = Query::new(sql);
    q.bind(req.asset_code.trim());
    q.bind(req.name.trim());
    q.bind(req.category.trim());
    q.bind(trim_opt(req.serial_no.as_deref()));
    q.bind(trim_opt(req.assigned_ma_nv.as_deref()));
    q.bind(trim_opt(req.assigned_date.as_deref()));
    q.bind(trim_opt(req.condition_status.as_deref()).unwrap_or("Good"));
    q.bind(trim_opt(req.notes.as_deref()));
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.first().and_then(|r| r.get::<i32, _>("id")).unwrap_or(0))
}

pub async fn update_asset(pool: &MssqlPool, id: i32, req: &UpdateAssetRequest) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmAssets
        SET asset_code = COALESCE(@P2, asset_code),
            name = COALESCE(@P3, name),
            category = COALESCE(@P4, category),
            serial_no = COALESCE(@P5, serial_no),
            assigned_ma_nv = @P6,
            assigned_date = TRY_CAST(@P7 AS DATE),
            condition_status = COALESCE(@P8, condition_status),
            notes = COALESCE(@P9, notes)
        WHERE id = @P1
    "#;
    let mut q = Query::new(sql);
    q.bind(id);
    q.bind(trim_opt(req.asset_code.as_deref()));
    q.bind(trim_opt(req.name.as_deref()));
    q.bind(trim_opt(req.category.as_deref()));
    q.bind(trim_opt(req.serial_no.as_deref()));
    q.bind(trim_opt(req.assigned_ma_nv.as_deref()));
    q.bind(trim_opt(req.assigned_date.as_deref()));
    q.bind(trim_opt(req.condition_status.as_deref()));
    q.bind(trim_opt(req.notes.as_deref()));
    q.execute(&mut conn).await?;
    Ok(())
}

pub async fn delete_asset(pool: &MssqlPool, id: i32) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("DELETE FROM dbo.tblHrmAssets WHERE id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

// ---------- Trainings ----------

fn map_training(r: &Row) -> HrmTraining {
    HrmTraining {
        id: r.get::<i32, _>("id").unwrap_or(0),
        title: col_str(r, "title"),
        category: col_opt_str(r, "category"),
        trainer: col_opt_str(r, "trainer"),
        start_date: col_opt_str(r, "start_date"),
        end_date: col_opt_str(r, "end_date"),
        status: col_str(r, "status"),
        participants: col_opt_str(r, "participants"),
        notes: col_opt_str(r, "notes"),
        created_at: col_str(r, "created_at"),
    }
}

pub async fn list_trainings(pool: &MssqlPool) -> Result<Vec<HrmTraining>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT id, title, category, trainer,
               CONVERT(VARCHAR(10), start_date, 23) AS start_date,
               CONVERT(VARCHAR(10), end_date, 23) AS end_date,
               status, participants, notes,
               CONVERT(VARCHAR(19), created_at, 120) AS created_at
        FROM dbo.tblHrmTrainings
        ORDER BY id DESC
    "#;
    let rows = Query::new(sql)
        .query(&mut conn)
        .await?
        .into_first_result()
        .await?;
    Ok(rows.iter().map(map_training).collect())
}

pub async fn create_training(pool: &MssqlPool, req: &CreateTrainingRequest) -> Result<i32> {
    let mut conn = pool.get().await?;
    let sql = r#"
        INSERT INTO dbo.tblHrmTrainings (title, category, trainer, start_date, end_date, status, participants, notes)
        OUTPUT INSERTED.id
        VALUES (@P1, @P2, @P3, TRY_CAST(@P4 AS DATE), TRY_CAST(@P5 AS DATE), @P6, @P7, @P8)
    "#;
    let mut q = Query::new(sql);
    q.bind(req.title.trim());
    q.bind(trim_opt(req.category.as_deref()));
    q.bind(trim_opt(req.trainer.as_deref()));
    q.bind(trim_opt(req.start_date.as_deref()));
    q.bind(trim_opt(req.end_date.as_deref()));
    q.bind(trim_opt(req.status.as_deref()).unwrap_or("Planned"));
    q.bind(trim_opt(req.participants.as_deref()));
    q.bind(trim_opt(req.notes.as_deref()));
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.first().and_then(|r| r.get::<i32, _>("id")).unwrap_or(0))
}

pub async fn update_training(pool: &MssqlPool, id: i32, req: &UpdateTrainingRequest) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmTrainings
        SET title = COALESCE(@P2, title),
            category = COALESCE(@P3, category),
            trainer = COALESCE(@P4, trainer),
            start_date = COALESCE(TRY_CAST(@P5 AS DATE), start_date),
            end_date = COALESCE(TRY_CAST(@P6 AS DATE), end_date),
            status = COALESCE(@P7, status),
            participants = COALESCE(@P8, participants),
            notes = COALESCE(@P9, notes)
        WHERE id = @P1
    "#;
    let mut q = Query::new(sql);
    q.bind(id);
    q.bind(trim_opt(req.title.as_deref()));
    q.bind(trim_opt(req.category.as_deref()));
    q.bind(trim_opt(req.trainer.as_deref()));
    q.bind(trim_opt(req.start_date.as_deref()));
    q.bind(trim_opt(req.end_date.as_deref()));
    q.bind(trim_opt(req.status.as_deref()));
    q.bind(trim_opt(req.participants.as_deref()));
    q.bind(trim_opt(req.notes.as_deref()));
    q.execute(&mut conn).await?;
    Ok(())
}

pub async fn delete_training(pool: &MssqlPool, id: i32) -> Result<()> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("DELETE FROM dbo.tblHrmTrainings WHERE id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}
