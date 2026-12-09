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
            (SELECT COUNT(*) FROM dbo.tblHrmContracts WHERE Status IN ('Active','Expiring') AND EndDate IS NOT NULL AND EndDate BETWEEN CAST(GETDATE() AS DATE) AND DATEADD(DAY, 30, CAST(GETDATE() AS DATE))) AS Expiring30d,
            (SELECT COUNT(*) FROM dbo.tblHrmContracts WHERE Status <> 'Terminated' AND EndDate IS NOT NULL AND EndDate < CAST(GETDATE() AS DATE)) AS ExpiredContracts,
            (SELECT COUNT(*) FROM dbo.tblHrmLifecycleTasks WHERE IsDone = 0) AS OpenLifecycleTasks,
            (SELECT COUNT(*) FROM dbo.tblHrmJobs WHERE Status = 'Open') AS OpenJobs,
            (SELECT COUNT(*) FROM dbo.tblHrmCandidates WHERE Stage NOT IN ('Hired','Rejected')) AS ActiveCandidates,
            (SELECT COUNT(*) FROM dbo.tblHrmCandidates WHERE Stage = 'Interview') AS InterviewCandidates,
            (SELECT COUNT(*) FROM dbo.tblHrmKpiGoals WHERE Status = 'InReview') AS KpiPendingReview,
            (SELECT AVG(CAST(ManagerScore AS FLOAT)) FROM dbo.tblHrmKpiGoals WHERE ManagerScore IS NOT NULL) AS KpiAvgScore,
            (SELECT COUNT(*) FROM dbo.tblHrmAssets WHERE AssignedMaNV IS NOT NULL AND LTRIM(RTRIM(AssignedMaNV)) <> '') AS AssignedAssets,
            (SELECT COUNT(*) FROM dbo.tblHrmTrainings WHERE Status IN ('Planned','Ongoing')) AS OngoingTrainings;
    "#;
    let stream = Query::new(sql).query(&mut conn).await?;
    let rows = stream.into_first_result().await?;
    Ok(match rows.into_iter().next() {
        Some(row) => HrmSuiteOverview {
            contracts_expiring_30d: row.get::<i32, _>("Expiring30d").unwrap_or(0) as i64,
            contracts_expired: row.get::<i32, _>("ExpiredContracts").unwrap_or(0) as i64,
            open_lifecycle_tasks: row.get::<i32, _>("OpenLifecycleTasks").unwrap_or(0) as i64,
            open_jobs: row.get::<i32, _>("OpenJobs").unwrap_or(0) as i64,
            active_candidates: row.get::<i32, _>("ActiveCandidates").unwrap_or(0) as i64,
            interview_candidates: row.get::<i32, _>("InterviewCandidates").unwrap_or(0) as i64,
            kpi_pending_review: row.get::<i32, _>("KpiPendingReview").unwrap_or(0) as i64,
            kpi_avg_score: row.get::<f64, _>("KpiAvgScore"),
            assigned_assets: row.get::<i32, _>("AssignedAssets").unwrap_or(0) as i64,
            ongoing_trainings: row.get::<i32, _>("OngoingTrainings").unwrap_or(0) as i64,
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
        id: r.get::<i32, _>("Id").unwrap_or(0),
        ma_nv: col_str(r, "MaNV"),
        contract_no: col_str(r, "ContractNo"),
        contract_type: col_str(r, "ContractType"),
        start_date: col_str(r, "StartDate"),
        end_date: col_opt_str(r, "EndDate"),
        job_title: col_opt_str(r, "JobTitle"),
        department: col_opt_str(r, "Department"),
        work_location: col_opt_str(r, "WorkLocation"),
        status: col_str(r, "Status"),
        notes: col_opt_str(r, "Notes"),
        created_at: col_str(r, "CreatedAt"),
    }
}

pub async fn list_contracts(pool: &MssqlPool, ma_nv: Option<&str>) -> Result<Vec<HrmContract>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT Id, MaNV, ContractNo, ContractType,
               CONVERT(VARCHAR(10), StartDate, 23) AS StartDate,
               CONVERT(VARCHAR(10), EndDate, 23) AS EndDate,
               JobTitle, Department, WorkLocation, Status, Notes,
               CONVERT(VARCHAR(19), CreatedAt, 120) AS CreatedAt
        FROM dbo.tblHrmContracts
        WHERE (@P1 IS NULL OR MaNV = @P1)
        ORDER BY Id DESC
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
            (MaNV, ContractNo, ContractType, StartDate, EndDate, JobTitle, Department, WorkLocation, Status, Notes)
        OUTPUT INSERTED.Id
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
    Ok(rows.first().and_then(|r| r.get::<i32, _>("Id")).unwrap_or(0))
}

pub async fn update_contract(pool: &MssqlPool, id: i32, req: &UpdateContractRequest) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmContracts
        SET ContractNo = COALESCE(@P2, ContractNo),
            ContractType = COALESCE(@P3, ContractType),
            StartDate = COALESCE(TRY_CAST(@P4 AS DATE), StartDate),
            EndDate = COALESCE(TRY_CAST(@P5 AS DATE), EndDate),
            JobTitle = COALESCE(@P6, JobTitle),
            Department = COALESCE(@P7, Department),
            WorkLocation = COALESCE(@P8, WorkLocation),
            Status = COALESCE(@P9, Status),
            Notes = COALESCE(@P10, Notes),
            UpdatedAt = SYSUTCDATETIME()
        WHERE Id = @P1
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
    let mut q = Query::new("DELETE FROM dbo.tblHrmContracts WHERE Id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

// ---------- Lifecycle Tasks ----------

fn map_lifecycle(r: &Row) -> HrmLifecycleTask {
    HrmLifecycleTask {
        id: r.get::<i32, _>("Id").unwrap_or(0),
        ma_nv: col_str(r, "MaNV"),
        flow_type: col_str(r, "FlowType"),
        title: col_str(r, "Title"),
        category: col_str(r, "Category"),
        due_date: col_opt_str(r, "DueDate"),
        assignee: col_opt_str(r, "Assignee"),
        is_done: r.get::<bool, _>("IsDone").unwrap_or(false),
        completed_at: col_opt_str(r, "CompletedAt"),
        created_at: col_str(r, "CreatedAt"),
    }
}

pub async fn list_lifecycle_tasks(
    pool: &MssqlPool,
    ma_nv: Option<&str>,
) -> Result<Vec<HrmLifecycleTask>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT Id, MaNV, FlowType, Title, Category,
               CONVERT(VARCHAR(10), DueDate, 23) AS DueDate,
               Assignee, IsDone,
               CONVERT(VARCHAR(19), CompletedAt, 120) AS CompletedAt,
               CONVERT(VARCHAR(19), CreatedAt, 120) AS CreatedAt
        FROM dbo.tblHrmLifecycleTasks
        WHERE (@P1 IS NULL OR MaNV = @P1)
        ORDER BY IsDone ASC, Id DESC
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
        INSERT INTO dbo.tblHrmLifecycleTasks (MaNV, FlowType, Title, Category, DueDate, Assignee)
        OUTPUT INSERTED.Id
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
    Ok(rows.first().and_then(|r| r.get::<i32, _>("Id")).unwrap_or(0))
}

pub async fn update_lifecycle_task(
    pool: &MssqlPool,
    id: i32,
    req: &UpdateLifecycleTaskRequest,
) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmLifecycleTasks
        SET IsDone = COALESCE(@P2, IsDone),
            CompletedAt = CASE
                WHEN @P2 = 1 THEN SYSUTCDATETIME()
                WHEN @P2 = 0 THEN NULL
                ELSE CompletedAt
            END,
            Title = COALESCE(@P3, Title),
            Category = COALESCE(@P4, Category),
            DueDate = COALESCE(TRY_CAST(@P5 AS DATE), DueDate),
            Assignee = COALESCE(@P6, Assignee)
        WHERE Id = @P1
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
    let mut q = Query::new("DELETE FROM dbo.tblHrmLifecycleTasks WHERE Id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

// ---------- Recruitment: Jobs & Candidates ----------

fn map_job(r: &Row) -> HrmJobOpening {
    HrmJobOpening {
        id: r.get::<i32, _>("Id").unwrap_or(0),
        title: col_str(r, "Title"),
        department: col_opt_str(r, "Department"),
        office: col_opt_str(r, "Office"),
        employment_type: col_str(r, "EmploymentType"),
        headcount: r.get::<i32, _>("Headcount").unwrap_or(1),
        priority: col_str(r, "Priority"),
        status: col_str(r, "Status"),
        description: col_opt_str(r, "Description"),
        candidate_count: r.get::<i32, _>("CandidateCount").unwrap_or(0) as i64,
        created_at: col_str(r, "CreatedAt"),
    }
}

pub async fn list_jobs(pool: &MssqlPool) -> Result<Vec<HrmJobOpening>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT j.Id, j.Title, j.Department, j.Office, j.EmploymentType, j.Headcount,
               j.Priority, j.Status, j.Description,
               (SELECT COUNT(*) FROM dbo.tblHrmCandidates c WHERE c.JobId = j.Id) AS CandidateCount,
               CONVERT(VARCHAR(19), j.CreatedAt, 120) AS CreatedAt
        FROM dbo.tblHrmJobs j
        ORDER BY j.Id DESC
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
        INSERT INTO dbo.tblHrmJobs (Title, Department, Office, EmploymentType, Headcount, Priority, Status, Description)
        OUTPUT INSERTED.Id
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
    Ok(rows.first().and_then(|r| r.get::<i32, _>("Id")).unwrap_or(0))
}

pub async fn update_job(pool: &MssqlPool, id: i32, req: &UpdateJobOpeningRequest) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmJobs
        SET Title = COALESCE(@P2, Title),
            Department = COALESCE(@P3, Department),
            Office = COALESCE(@P4, Office),
            EmploymentType = COALESCE(@P5, EmploymentType),
            Headcount = COALESCE(@P6, Headcount),
            Priority = COALESCE(@P7, Priority),
            Status = COALESCE(@P8, Status),
            Description = COALESCE(@P9, Description)
        WHERE Id = @P1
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
    let mut q = Query::new("DELETE FROM dbo.tblHrmCandidates WHERE JobId = @P1; DELETE FROM dbo.tblHrmJobs WHERE Id = @P1;");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

fn map_candidate(r: &Row) -> HrmCandidate {
    HrmCandidate {
        id: r.get::<i32, _>("Id").unwrap_or(0),
        job_id: r.get::<i32, _>("JobId").unwrap_or(0),
        job_title: col_opt_str(r, "JobTitle"),
        full_name: col_str(r, "FullName"),
        email: col_opt_str(r, "Email"),
        phone: col_opt_str(r, "Phone"),
        source: col_opt_str(r, "Source"),
        stage: col_str(r, "Stage"),
        rating: r.get::<i32, _>("Rating").unwrap_or(3),
        interview_date: col_opt_str(r, "InterviewDate"),
        notes: col_opt_str(r, "Notes"),
        hired_ma_nv: col_opt_str(r, "HiredMaNV"),
        created_at: col_str(r, "CreatedAt"),
    }
}

pub async fn list_candidates(pool: &MssqlPool, job_id: Option<i32>) -> Result<Vec<HrmCandidate>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT c.Id, c.JobId, j.Title AS JobTitle, c.FullName, c.Email, c.Phone,
               c.Source, c.Stage, c.Rating,
               CONVERT(VARCHAR(10), c.InterviewDate, 23) AS InterviewDate,
               c.Notes, c.HiredMaNV,
               CONVERT(VARCHAR(19), c.CreatedAt, 120) AS CreatedAt
        FROM dbo.tblHrmCandidates c
        LEFT JOIN dbo.tblHrmJobs j ON j.Id = c.JobId
        WHERE (@P1 IS NULL OR c.JobId = @P1)
        ORDER BY c.Id DESC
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
            (JobId, FullName, Email, Phone, Source, Stage, Rating, InterviewDate, Notes, HiredMaNV)
        OUTPUT INSERTED.Id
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
    Ok(rows.first().and_then(|r| r.get::<i32, _>("Id")).unwrap_or(0))
}

pub async fn update_candidate(
    pool: &MssqlPool,
    id: i32,
    req: &UpsertCandidateRequest,
) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmCandidates
        SET JobId = COALESCE(@P2, JobId),
            FullName = COALESCE(@P3, FullName),
            Email = COALESCE(@P4, Email),
            Phone = COALESCE(@P5, Phone),
            Source = COALESCE(@P6, Source),
            Stage = COALESCE(@P7, Stage),
            Rating = COALESCE(@P8, Rating),
            InterviewDate = COALESCE(TRY_CAST(@P9 AS DATE), InterviewDate),
            Notes = COALESCE(@P10, Notes),
            HiredMaNV = COALESCE(@P11, HiredMaNV),
            UpdatedAt = SYSUTCDATETIME()
        WHERE Id = @P1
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
    let mut q = Query::new("DELETE FROM dbo.tblHrmCandidates WHERE Id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

// ---------- KPI / OKR ----------

fn map_kpi(r: &Row) -> HrmKpiGoal {
    HrmKpiGoal {
        id: r.get::<i32, _>("Id").unwrap_or(0),
        ma_nv: col_str(r, "MaNV"),
        cycle: col_str(r, "Cycle"),
        title: col_str(r, "Title"),
        metric_target: col_opt_str(r, "MetricTarget"),
        weight: r.get::<i32, _>("Weight").unwrap_or(25),
        self_score: r.get::<f64, _>("SelfScore"),
        manager_score: r.get::<f64, _>("ManagerScore"),
        status: col_str(r, "Status"),
        self_comment: col_opt_str(r, "SelfComment"),
        manager_comment: col_opt_str(r, "ManagerComment"),
        created_at: col_str(r, "CreatedAt"),
    }
}

pub async fn list_kpi_goals(
    pool: &MssqlPool,
    ma_nv: Option<&str>,
    cycle: Option<&str>,
) -> Result<Vec<HrmKpiGoal>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT Id, MaNV, Cycle, Title, MetricTarget, Weight,
               CAST(SelfScore AS FLOAT) AS SelfScore,
               CAST(ManagerScore AS FLOAT) AS ManagerScore,
               Status, SelfComment, ManagerComment,
               CONVERT(VARCHAR(19), CreatedAt, 120) AS CreatedAt
        FROM dbo.tblHrmKpiGoals
        WHERE (@P1 IS NULL OR MaNV = @P1)
          AND (@P2 IS NULL OR Cycle = @P2)
        ORDER BY Id DESC
    "#;
    let mut q = Query::new(sql);
    q.bind(trim_opt(ma_nv));
    q.bind(trim_opt(cycle));
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.iter().map(map_kpi).collect())
}

pub async fn get_kpi_goal_owner(pool: &MssqlPool, id: i32) -> Result<Option<String>> {
    let mut conn = pool.get().await?;
    let mut q = Query::new("SELECT MaNV FROM dbo.tblHrmKpiGoals WHERE Id = @P1");
    q.bind(id);
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.first().map(|r| col_str(r, "MaNV")))
}

pub async fn create_kpi_goal(pool: &MssqlPool, req: &CreateKpiGoalRequest) -> Result<i32> {
    let mut conn = pool.get().await?;
    let sql = r#"
        INSERT INTO dbo.tblHrmKpiGoals (MaNV, Cycle, Title, MetricTarget, Weight, Status)
        OUTPUT INSERTED.Id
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
    Ok(rows.first().and_then(|r| r.get::<i32, _>("Id")).unwrap_or(0))
}

pub async fn update_kpi_goal(pool: &MssqlPool, id: i32, req: &UpdateKpiGoalRequest) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmKpiGoals
        SET Title = COALESCE(@P2, Title),
            MetricTarget = COALESCE(@P3, MetricTarget),
            Weight = COALESCE(@P4, Weight),
            SelfScore = COALESCE(@P5, SelfScore),
            ManagerScore = COALESCE(@P6, ManagerScore),
            Status = COALESCE(@P7, Status),
            SelfComment = COALESCE(@P8, SelfComment),
            ManagerComment = COALESCE(@P9, ManagerComment),
            UpdatedAt = SYSUTCDATETIME()
        WHERE Id = @P1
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
    let mut q = Query::new("DELETE FROM dbo.tblHrmKpiGoals WHERE Id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

// ---------- Assets ----------

fn map_asset(r: &Row) -> HrmAsset {
    HrmAsset {
        id: r.get::<i32, _>("Id").unwrap_or(0),
        asset_code: col_str(r, "AssetCode"),
        name: col_str(r, "Name"),
        category: col_str(r, "Category"),
        serial_no: col_opt_str(r, "SerialNo"),
        assigned_ma_nv: col_opt_str(r, "AssignedMaNV"),
        assigned_date: col_opt_str(r, "AssignedDate"),
        condition_status: col_str(r, "ConditionStatus"),
        notes: col_opt_str(r, "Notes"),
        created_at: col_str(r, "CreatedAt"),
    }
}

pub async fn list_assets(pool: &MssqlPool, ma_nv: Option<&str>) -> Result<Vec<HrmAsset>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT Id, AssetCode, Name, Category, SerialNo, AssignedMaNV,
               CONVERT(VARCHAR(10), AssignedDate, 23) AS AssignedDate,
               ConditionStatus, Notes,
               CONVERT(VARCHAR(19), CreatedAt, 120) AS CreatedAt
        FROM dbo.tblHrmAssets
        WHERE (@P1 IS NULL OR AssignedMaNV = @P1)
        ORDER BY Id DESC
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
            (AssetCode, Name, Category, SerialNo, AssignedMaNV, AssignedDate, ConditionStatus, Notes)
        OUTPUT INSERTED.Id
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
    Ok(rows.first().and_then(|r| r.get::<i32, _>("Id")).unwrap_or(0))
}

pub async fn update_asset(pool: &MssqlPool, id: i32, req: &UpdateAssetRequest) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmAssets
        SET AssetCode = COALESCE(@P2, AssetCode),
            Name = COALESCE(@P3, Name),
            Category = COALESCE(@P4, Category),
            SerialNo = COALESCE(@P5, SerialNo),
            AssignedMaNV = @P6,
            AssignedDate = TRY_CAST(@P7 AS DATE),
            ConditionStatus = COALESCE(@P8, ConditionStatus),
            Notes = COALESCE(@P9, Notes),
            UpdatedAt = SYSUTCDATETIME()
        WHERE Id = @P1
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
    let mut q = Query::new("DELETE FROM dbo.tblHrmAssets WHERE Id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}

// ---------- Trainings ----------

fn map_training(r: &Row) -> HrmTraining {
    HrmTraining {
        id: r.get::<i32, _>("Id").unwrap_or(0),
        title: col_str(r, "Title"),
        category: col_opt_str(r, "Category"),
        trainer: col_opt_str(r, "Trainer"),
        start_date: col_opt_str(r, "StartDate"),
        end_date: col_opt_str(r, "EndDate"),
        status: col_str(r, "Status"),
        participants: col_opt_str(r, "Participants"),
        notes: col_opt_str(r, "Notes"),
        created_at: col_str(r, "CreatedAt"),
    }
}

pub async fn list_trainings(pool: &MssqlPool) -> Result<Vec<HrmTraining>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT Id, Title, Category, Trainer,
               CONVERT(VARCHAR(10), StartDate, 23) AS StartDate,
               CONVERT(VARCHAR(10), EndDate, 23) AS EndDate,
               Status, Participants, Notes,
               CONVERT(VARCHAR(19), CreatedAt, 120) AS CreatedAt
        FROM dbo.tblHrmTrainings
        ORDER BY Id DESC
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
        INSERT INTO dbo.tblHrmTrainings (Title, Category, Trainer, StartDate, EndDate, Status, Participants, Notes)
        OUTPUT INSERTED.Id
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
    Ok(rows.first().and_then(|r| r.get::<i32, _>("Id")).unwrap_or(0))
}

pub async fn update_training(pool: &MssqlPool, id: i32, req: &UpdateTrainingRequest) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        UPDATE dbo.tblHrmTrainings
        SET Title = COALESCE(@P2, Title),
            Category = COALESCE(@P3, Category),
            Trainer = COALESCE(@P4, Trainer),
            StartDate = COALESCE(TRY_CAST(@P5 AS DATE), StartDate),
            EndDate = COALESCE(TRY_CAST(@P6 AS DATE), EndDate),
            Status = COALESCE(@P7, Status),
            Participants = COALESCE(@P8, Participants),
            Notes = COALESCE(@P9, Notes)
        WHERE Id = @P1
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
    let mut q = Query::new("DELETE FROM dbo.tblHrmTrainings WHERE Id = @P1");
    q.bind(id);
    q.execute(&mut conn).await?;
    Ok(())
}
