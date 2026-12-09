use anyhow::{Context, Result};
use async_trait::async_trait;
use bb8::Pool;
use chrono::{Datelike, NaiveDate, NaiveDateTime};
use rust_decimal::prelude::ToPrimitive;
use rust_decimal::Decimal;
use tiberius::{AuthMethod, Client, Config, Query};
use tokio::net::TcpStream;
use tokio_util::compat::{Compat, TokioAsyncWriteCompatExt};

use crate::config::DbConfig;
use crate::models::attendance::{CameraDailyAggregate, ChamCongRow, FormFillRecord};
use crate::models::auth::{AccountProfile, UpdateMyProfileRequest, UserInfo, UserRecord};
use crate::models::hanet::HanetWebhookPayload;
use crate::models::hrm::{
    HrmDayLeaveTag, HrmEmployeeDetailResponse, HrmEmployeeRecord, HrmHolidayRecord,
    HrmLeaveFormItem, HrmMonthlyMeta, HrmMonthlyRecord, HrmMonthlyResponse, HrmOvertimeRecord,
    HrmPeriodNote, HrmTimesheetResponse, HrmTimesheetRow,
};

pub type MssqlPool = Pool<TiberiusConnectionManager>;

pub struct TiberiusConnectionManager {
    config: Config,
}

impl TiberiusConnectionManager {
    pub fn new(db: &DbConfig) -> Self {
        let mut config = Config::new();
        config.host(&db.host);
        config.port(db.port);
        config.database(&db.database);
        config.authentication(AuthMethod::sql_server(&db.user, &db.password));
        if db.trust_cert {
            config.trust_cert();
        }
        Self { config }
    }
}

#[async_trait]
impl bb8::ManageConnection for TiberiusConnectionManager {
    type Connection = Client<Compat<TcpStream>>;
    type Error = tiberius::error::Error;

    async fn connect(&self) -> std::result::Result<Self::Connection, Self::Error> {
        let tcp = TcpStream::connect(self.config.get_addr()).await?;
        tcp.set_nodelay(true)?;
        Client::connect(self.config.clone(), tcp.compat_write()).await
    }

    async fn is_valid(&self, conn: &mut Self::Connection) -> std::result::Result<(), Self::Error> {
        conn.simple_query("SELECT 1").await?.into_results().await?;
        Ok(())
    }

    fn has_broken(&self, _conn: &mut Self::Connection) -> bool {
        false
    }
}

pub async fn create_pool(db: &DbConfig, max_size: u32) -> Result<MssqlPool> {
    let manager = TiberiusConnectionManager::new(db);
    Pool::builder()
        .max_size(max_size)
        .build(manager)
        .await
        .with_context(|| format!("Failed to create SQL pool for {}:{}", db.host, db.port))
}

/// Upserts a person from Hanet `Face Data` (`data_type = "person"`).
/// Preserves existing non-null `MaNV` / `AliasID` if incoming `aliasID` is empty.
pub async fn upsert_camera_person(pool: &MssqlPool, payload: &HanetWebhookPayload) -> Result<()> {
    let person_id = payload
        .person_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .context("Missing personID in person webhook")?;

    let alias_id = payload.normalized_alias_id();
    let ma_nv = alias_id.clone();

    let mut conn = pool.get().await?;
    let sql = r#"
        MERGE dbo.tblCameraPerson AS target
        USING (SELECT @P1 AS PersonID) AS source
        ON target.PersonID = source.PersonID
        WHEN MATCHED THEN
            UPDATE SET
                AliasID     = COALESCE(@P2, target.AliasID),
                MaNV        = COALESCE(@P3, target.MaNV),
                PersonName  = COALESCE(@P4, target.PersonName),
                PersonTitle = COALESCE(@P5, target.PersonTitle),
                PersonType  = COALESCE(@P6, target.PersonType),
                PlaceID     = COALESCE(@P7, target.PlaceID),
                PlaceName   = COALESCE(@P8, target.PlaceName),
                AvatarUrl   = COALESCE(@P9, target.AvatarUrl),
                UpdatedAt   = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN
            INSERT (PersonID, AliasID, MaNV, PersonName, PersonTitle, PersonType, PlaceID, PlaceName, AvatarUrl, UpdatedAt)
            VALUES (@P1, @P2, @P3, @P4, @P5, @P6, @P7, @P8, @P9, SYSUTCDATETIME());
    "#;

    let mut query = Query::new(sql);
    query.bind(person_id);
    query.bind(alias_id.as_deref());
    query.bind(ma_nv.as_deref());
    query.bind(payload.person_name.as_deref());
    query.bind(payload.person_title.as_deref());
    query.bind(payload.person_type);
    query.bind(payload.place_id.as_deref());
    query.bind(payload.place_name.as_deref());
    query.bind(payload.avatar.as_deref());
    query.execute(&mut conn).await?;
    Ok(())
}

/// Looks up `MaNV` (or `AliasID`) in `tblCameraPerson` by `PersonID`.
pub async fn find_ma_nv_by_person_id(pool: &MssqlPool, person_id: &str) -> Result<Option<String>> {
    let mut conn = pool.get().await?;
    let mut query = Query::new(
        "SELECT TOP 1 COALESCE(NULLIF(LTRIM(RTRIM(MaNV)), ''), NULLIF(LTRIM(RTRIM(AliasID)), '')) AS MaNV
         FROM dbo.tblCameraPerson WHERE PersonID = @P1",
    );
    query.bind(person_id);
    let rows = query.query(&mut conn).await?.into_first_result().await?;
    if let Some(row) = rows.into_iter().next() {
        let ma_nv: Option<&str> = row.get("MaNV");
        return Ok(ma_nv.map(ToString::to_string));
    }
    Ok(None)
}

/// Inserts a raw checkin log into `tblCameraCheckinLog`, idempotent on `LogId`.
/// Returns `true` if a new row was inserted, `false` if duplicate `LogId`.
pub async fn insert_checkin_log(
    pool: &MssqlPool,
    payload: &HanetWebhookPayload,
    checkin_date: NaiveDateTime,
) -> Result<bool> {
    let person_id = payload
        .person_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .context("Missing personID in CheckinData webhook")?;

    let mask_u8: Option<u8> = payload.mask.and_then(|m| u8::try_from(m).ok());
    let alias_id = payload.normalized_alias_id();

    let mut conn = pool.get().await?;
    let sql = r#"
        IF NOT EXISTS (SELECT 1 FROM dbo.tblCameraCheckinLog WHERE LogId = @P1)
        BEGIN
            INSERT INTO dbo.tblCameraCheckinLog (
                LogId, PersonID, AliasID, PersonName, PersonTitle,
                PlaceID, PlaceName, DeviceID, DeviceName,
                CheckinDate, CheckinTimeMs, DetectedImageUrl,
                Mask, ActionType, RawHash, CreatedAt
            )
            VALUES (
                @P1, @P2, @P3, @P4, @P5,
                @P6, @P7, @P8, @P9,
                @P10, @P11, @P12,
                @P13, @P14, @P15, SYSUTCDATETIME()
            );
            SELECT CAST(1 AS BIT) AS Inserted;
        END
        ELSE
        BEGIN
            SELECT CAST(0 AS BIT) AS Inserted;
        END
    "#;

    let mut query = Query::new(sql);
    query.bind(payload.id.as_str());
    query.bind(person_id);
    query.bind(alias_id.as_deref());
    query.bind(payload.person_name.as_deref());
    query.bind(payload.person_title.as_deref());
    query.bind(payload.place_id.as_deref());
    query.bind(payload.place_name.as_deref());
    query.bind(payload.device_id.as_deref());
    query.bind(payload.device_name.as_deref());
    query.bind(checkin_date);
    query.bind(payload.time);
    query.bind(payload.detected_image_url.as_deref());
    query.bind(mask_u8);
    query.bind(payload.action_type.as_deref());
    query.bind(payload.hash.as_deref());

    let rows = query.query(&mut conn).await?.into_first_result().await?;
    let inserted = rows
        .into_iter()
        .next()
        .and_then(|r| r.get::<bool, _>("Inserted"))
        .unwrap_or(false);
    Ok(inserted)
}

/// Reads aggregated daily camera checkins (`MIN`, `MAX` when `COUNT(*) > 1`) from `ChamCongDB`.
pub async fn fetch_camera_aggregates(
    pool: &MssqlPool,
    from_date: NaiveDate,
    to_date: NaiveDate,
    ma_nv_filter: Option<&str>,
) -> Result<Vec<CameraDailyAggregate>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        WITH ResolvedLogs AS (
            SELECT
                COALESCE(
                    NULLIF(LTRIM(RTRIM(l.AliasID)), ''),
                    NULLIF(LTRIM(RTRIM(p.MaNV)), ''),
                    NULLIF(LTRIM(RTRIM(p.AliasID)), '')
                ) AS MaNV,
                l.PersonID,
                COALESCE(l.PersonName, p.PersonName) AS PersonName,
                COALESCE(l.PlaceID, p.PlaceID) AS PlaceID,
                COALESCE(l.PlaceName, p.PlaceName) AS PlaceName,
                CAST(l.CheckinDate AS DATE) AS WorkDate,
                l.CheckinDate,
                l.DetectedImageUrl,
                l.Id
            FROM dbo.tblCameraCheckinLog l
            LEFT JOIN dbo.tblCameraPerson p ON l.PersonID = p.PersonID
            WHERE CAST(l.CheckinDate AS DATE) BETWEEN @P1 AND @P2
        ),
        RankedLogs AS (
            SELECT
                *,
                ROW_NUMBER() OVER (PARTITION BY MaNV, WorkDate ORDER BY CheckinDate ASC, Id ASC) AS rn_asc,
                ROW_NUMBER() OVER (PARTITION BY MaNV, WorkDate ORDER BY CheckinDate DESC, Id DESC) AS rn_desc,
                COUNT(*) OVER (PARTITION BY MaNV, WorkDate) AS TotalCount
            FROM ResolvedLogs
            WHERE MaNV IS NOT NULL
              AND (@P3 IS NULL OR MaNV = @P3)
        )
        SELECT
            MaNV,
            WorkDate,
            MAX(PersonID) AS PersonID,
            MAX(PersonName) AS PersonName,
            MAX(CASE WHEN rn_asc = 1 THEN PlaceID END) AS PlaceID,
            MAX(CASE WHEN rn_asc = 1 THEN PlaceName END) AS PlaceName,
            MIN(CheckinDate) AS CheckInTime,
            CASE WHEN MAX(TotalCount) > 1 THEN MAX(CheckinDate) ELSE NULL END AS CheckOutTime,
            MAX(CASE WHEN rn_asc = 1 THEN DetectedImageUrl END) AS CheckInImageUrl,
            CASE WHEN MAX(TotalCount) > 1 THEN MAX(CASE WHEN rn_desc = 1 THEN DetectedImageUrl END) ELSE NULL END AS CheckOutImageUrl,
            MAX(TotalCount) AS TotalCheckinCount
        FROM RankedLogs
        GROUP BY MaNV, WorkDate
    "#;

    let mut query = Query::new(sql);
    query.bind(from_date);
    query.bind(to_date);
    query.bind(ma_nv_filter);

    let rows = query.query(&mut conn).await?.into_first_result().await?;
    let mut result = Vec::with_capacity(rows.len());

    for row in rows {
        let ma_nv: &str = row.get("MaNV").context("Missing MaNV in camera aggregate")?;
        let work_date: NaiveDate = row.get("WorkDate").context("Missing WorkDate")?;
        let check_in_time: NaiveDateTime = row.get("CheckInTime").context("Missing CheckInTime")?;
        let check_out_time: Option<NaiveDateTime> = row.get("CheckOutTime");
        let total_checkin_count: i32 = row.get("TotalCheckinCount").unwrap_or(1);

        result.push(CameraDailyAggregate {
            ma_nv: ma_nv.to_string(),
            person_id: row.get::<&str, _>("PersonID").map(ToString::to_string),
            person_name: row.get::<&str, _>("PersonName").map(ToString::to_string),
            place_id: row.get::<&str, _>("PlaceID").map(ToString::to_string),
            place_name: row.get::<&str, _>("PlaceName").map(ToString::to_string),
            work_date,
            check_in_time,
            check_out_time,
            check_in_image_url: row.get::<&str, _>("CheckInImageUrl").map(ToString::to_string),
            check_out_image_url: row.get::<&str, _>("CheckOutImageUrl").map(ToString::to_string),
            total_checkin_count,
        });
    }

    Ok(result)
}

/// Reads approved forms from `Ezequotepersonalmanagement.dbo.tblFormFill` (read-only server).
/// Filters `DateTimeLeaderAccept IS NOT NULL` and casts nvarchar numeric columns with `TRY_CAST`.
pub async fn fetch_approved_forms(
    pool: &MssqlPool,
    from_date: Option<NaiveDate>,
    to_date: Option<NaiveDate>,
    ma_nv_filter: Option<&str>,
) -> Result<Vec<FormFillRecord>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT
            id,
            LTRIM(RTRIM(MaNV)) AS MaNV,
            TenNV,
            NULLIF(LTRIM(RTRIM(TenEng)), '') AS TenEng,
            Team,
            Office,
            Position,
            Servive,
            Session,
            Approver,
            DateTimeLeaderAccept,
            FromDate,
            ToDate,
            COALESCE(TRY_CAST(TotalDayOff AS DECIMAL(5,2)), 0) AS TotalDayOff,
            COALESCE(TRY_CAST(TotalHoursDiTre AS DECIMAL(5,2)), 0) AS TotalHoursDiTre,
            COALESCE(TRY_CAST(TotalHoursVeSom AS DECIMAL(5,2)), 0) AS TotalHoursVeSom,
            COALESCE(TRY_CAST(TotalHoursGoOut AS DECIMAL(5,2)), 0) AS TotalHoursGoOut,
            COALESCE(TRY_CAST(DayOT AS DECIMAL(5,2)), 0) AS DayOT
        FROM dbo.tblFormFill
        WHERE DateTimeLeaderAccept IS NOT NULL
          AND MaNV IS NOT NULL
          AND LTRIM(RTRIM(MaNV)) <> ''
          AND FromDate IS NOT NULL
          AND ToDate IS NOT NULL
          AND (@P2 IS NULL OR CAST(FromDate AS DATE) <= @P2)
          AND (@P1 IS NULL OR CAST(ToDate AS DATE) >= @P1)
          AND (@P3 IS NULL OR LTRIM(RTRIM(MaNV)) = @P3)
        ORDER BY FromDate DESC, id DESC
    "#;

    let mut query = Query::new(sql);
    query.bind(from_date);
    query.bind(to_date);
    query.bind(ma_nv_filter);

    let rows = query.query(&mut conn).await?.into_first_result().await?;
    let mut result = Vec::with_capacity(rows.len());

    for row in rows {
        let id: i32 = row.get("id").context("Missing id in tblFormFill")?;
        let ma_nv: &str = row.get("MaNV").context("Missing MaNV in tblFormFill")?;
        let from_dt: NaiveDateTime = row.get("FromDate").context("Missing FromDate")?;
        let to_dt: NaiveDateTime = row.get("ToDate").context("Missing ToDate")?;

        let dec_to_f64 = |col: &str| -> f64 {
            row.get::<Decimal, _>(col)
                .and_then(|d| d.to_f64())
                .unwrap_or(0.0)
        };

        result.push(FormFillRecord {
            id,
            ma_nv: ma_nv.to_string(),
            ten_nv: row.get::<&str, _>("TenNV").map(ToString::to_string),
            ten_eng: row.get::<&str, _>("TenEng").map(ToString::to_string),
            team: row.get::<&str, _>("Team").map(ToString::to_string),
            office: row.get::<&str, _>("Office").map(ToString::to_string),
            position: row.get::<&str, _>("Position").map(ToString::to_string),
            servive: row.get::<&str, _>("Servive").map(ToString::to_string),
            session: row.get::<&str, _>("Session").map(ToString::to_string),
            approver: row.get::<&str, _>("Approver").map(ToString::to_string),
            date_time_leader_accept: row.get("DateTimeLeaderAccept"),
            from_date: from_dt,
            to_date: to_dt,
            total_day_off: dec_to_f64("TotalDayOff"),
            total_hours_di_tre: dec_to_f64("TotalHoursDiTre"),
            total_hours_ve_som: dec_to_f64("TotalHoursVeSom"),
            total_hours_go_out: dec_to_f64("TotalHoursGoOut"),
            day_ot: dec_to_f64("DayOT"),
        });
    }

    Ok(result)
}

/// Upserts a calculated attendance row into `ChamCongDB.dbo.tblChamCong`.
pub async fn upsert_cham_cong(pool: &MssqlPool, row: &ChamCongRow) -> Result<()> {
    let mut conn = pool.get().await?;
    let sql = r#"
        MERGE dbo.tblChamCong AS target
        USING (SELECT @P1 AS MaNV, @P2 AS WorkDate) AS source
        ON target.MaNV = source.MaNV AND target.WorkDate = source.WorkDate
        WHEN MATCHED THEN
            UPDATE SET
                PersonID             = COALESCE(@P3, target.PersonID),
                TenNV                = COALESCE(@P4, target.TenNV),
                Team                 = COALESCE(@P5, target.Team),
                Office               = COALESCE(@P6, target.Office),
                Position             = COALESCE(@P7, target.Position),
                Month                = @P8,
                Year                 = @P9,
                PlaceID              = COALESCE(@P10, target.PlaceID),
                PlaceName            = COALESCE(@P11, target.PlaceName),
                CheckInTime          = @P12,
                CheckOutTime         = @P13,
                CheckInImageUrl      = @P14,
                CheckOutImageUrl     = @P15,
                TotalCheckinCount    = @P16,
                WorkedHours          = @P17,
                LateMinutes          = @P18,
                EarlyLeaveMinutes    = @P19,
                FormFillIds          = @P20,
                Servive              = @P21,
                Session              = @P22,
                Approver             = @P23,
                DateTimeLeaderAccept = @P24,
                TotalDayOff          = @P25,
                TotalHoursDiTre      = @P26,
                TotalHoursVeSom      = @P27,
                TotalHoursGoOut      = @P28,
                DayOT                = @P29,
                WorkDayValue         = @P30,
                AttendanceStatus     = @P31,
                IsCalculate          = @P32,
                Note                 = COALESCE(@P33, target.Note),
                UpdatedAt            = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN
            INSERT (
                MaNV, WorkDate, PersonID, TenNV, Team, Office, Position,
                Month, Year, PlaceID, PlaceName,
                CheckInTime, CheckOutTime, CheckInImageUrl, CheckOutImageUrl, TotalCheckinCount,
                WorkedHours, LateMinutes, EarlyLeaveMinutes,
                FormFillIds, Servive, Session, Approver, DateTimeLeaderAccept,
                TotalDayOff, TotalHoursDiTre, TotalHoursVeSom, TotalHoursGoOut, DayOT,
                WorkDayValue, AttendanceStatus, IsCalculate, Note,
                CreatedAt, UpdatedAt
            )
            VALUES (
                @P1, @P2, @P3, @P4, @P5, @P6, @P7,
                @P8, @P9, @P10, @P11,
                @P12, @P13, @P14, @P15, @P16,
                @P17, @P18, @P19,
                @P20, @P21, @P22, @P23, @P24,
                @P25, @P26, @P27, @P28, @P29,
                @P30, @P31, @P32, @P33,
                SYSUTCDATETIME(), SYSUTCDATETIME()
            );
    "#;

    let mut query = Query::new(sql);
    query.bind(row.ma_nv.as_str());
    query.bind(row.work_date);
    query.bind(row.person_id.as_deref());
    query.bind(row.ten_nv.as_deref());
    query.bind(row.team.as_deref());
    query.bind(row.office.as_deref());
    query.bind(row.position.as_deref());
    query.bind(row.month);
    query.bind(row.year);
    query.bind(row.place_id.as_deref());
    query.bind(row.place_name.as_deref());
    query.bind(row.check_in_time);
    query.bind(row.check_out_time);
    query.bind(row.check_in_image_url.as_deref());
    query.bind(row.check_out_image_url.as_deref());
    query.bind(row.total_checkin_count);
    query.bind(row.worked_hours.to_f64().unwrap_or(0.0));
    query.bind(row.late_minutes);
    query.bind(row.early_leave_minutes);
    query.bind(row.form_fill_ids.as_deref());
    query.bind(row.servive.as_deref());
    query.bind(row.session.as_deref());
    query.bind(row.approver.as_deref());
    query.bind(row.date_time_leader_accept);
    query.bind(row.total_day_off.to_f64().unwrap_or(0.0));
    query.bind(row.total_hours_di_tre.to_f64().unwrap_or(0.0));
    query.bind(row.total_hours_ve_som.to_f64().unwrap_or(0.0));
    query.bind(row.total_hours_go_out.to_f64().unwrap_or(0.0));
    query.bind(row.day_ot.to_f64().unwrap_or(0.0));
    query.bind(row.work_day_value.to_f64().unwrap_or(0.0));
    query.bind(row.attendance_status.as_str());
    query.bind(row.is_calculate);
    query.bind(row.note.as_deref());

    query.execute(&mut conn).await?;
    Ok(())
}

/// Queries `tblChamCong` for reporting/inspection.
pub async fn list_cham_cong(
    pool: &MssqlPool,
    from_date: Option<NaiveDate>,
    to_date: Option<NaiveDate>,
    ma_nv_filter: Option<&str>,
) -> Result<Vec<ChamCongRow>> {
    let mut conn = pool.get().await?;
    let sql = r#"
        SELECT
            MaNV, PersonID, TenNV, Team, Office, Position,
            WorkDate, Month, Year, PlaceID, PlaceName,
            CheckInTime, CheckOutTime, CheckInImageUrl, CheckOutImageUrl, TotalCheckinCount,
            WorkedHours, LateMinutes, EarlyLeaveMinutes,
            FormFillIds, Servive, Session, Approver, DateTimeLeaderAccept,
            TotalDayOff, TotalHoursDiTre, TotalHoursVeSom, TotalHoursGoOut, DayOT,
            WorkDayValue, AttendanceStatus, IsCalculate, Note
        FROM dbo.tblChamCong
        WHERE (@P1 IS NULL OR WorkDate >= @P1)
          AND (@P2 IS NULL OR WorkDate <= @P2)
          AND (@P3 IS NULL OR MaNV = @P3)
        ORDER BY WorkDate DESC, MaNV ASC
    "#;

    let mut query = Query::new(sql);
    query.bind(from_date);
    query.bind(to_date);
    query.bind(ma_nv_filter);

    let rows = query.query(&mut conn).await?.into_first_result().await?;
    let mut result = Vec::with_capacity(rows.len());

    for row in rows {
        result.push(ChamCongRow {
            ma_nv: row.get::<&str, _>("MaNV").unwrap_or_default().to_string(),
            person_id: row.get::<&str, _>("PersonID").map(ToString::to_string),
            ten_nv: row.get::<&str, _>("TenNV").map(ToString::to_string),
            team: row.get::<&str, _>("Team").map(ToString::to_string),
            office: row.get::<&str, _>("Office").map(ToString::to_string),
            position: row.get::<&str, _>("Position").map(ToString::to_string),
            work_date: row.get("WorkDate").context("Missing WorkDate")?,
            month: row.get("Month").unwrap_or(0),
            year: row.get("Year").unwrap_or(0),
            place_id: row.get::<&str, _>("PlaceID").map(ToString::to_string),
            place_name: row.get::<&str, _>("PlaceName").map(ToString::to_string),
            check_in_time: row.get("CheckInTime"),
            check_out_time: row.get("CheckOutTime"),
            check_in_image_url: row.get::<&str, _>("CheckInImageUrl").map(ToString::to_string),
            check_out_image_url: row.get::<&str, _>("CheckOutImageUrl").map(ToString::to_string),
            total_checkin_count: row.get("TotalCheckinCount").unwrap_or(0),
            worked_hours: row.get("WorkedHours").unwrap_or(Decimal::ZERO),
            late_minutes: row.get("LateMinutes").unwrap_or(0),
            early_leave_minutes: row.get("EarlyLeaveMinutes").unwrap_or(0),
            form_fill_ids: row.get::<&str, _>("FormFillIds").map(ToString::to_string),
            servive: row.get::<&str, _>("Servive").map(ToString::to_string),
            session: row.get::<&str, _>("Session").map(ToString::to_string),
            approver: row.get::<&str, _>("Approver").map(ToString::to_string),
            date_time_leader_accept: row.get("DateTimeLeaderAccept"),
            total_day_off: row.get("TotalDayOff").unwrap_or(Decimal::ZERO),
            total_hours_di_tre: row.get("TotalHoursDiTre").unwrap_or(Decimal::ZERO),
            total_hours_ve_som: row.get("TotalHoursVeSom").unwrap_or(Decimal::ZERO),
            total_hours_go_out: row.get("TotalHoursGoOut").unwrap_or(Decimal::ZERO),
            day_ot: row.get("DayOT").unwrap_or(Decimal::ZERO),
            work_day_value: row.get("WorkDayValue").unwrap_or(Decimal::ZERO),
            attendance_status: row
                .get::<&str, _>("AttendanceStatus")
                .unwrap_or("ABSENT")
                .to_string(),
            is_calculate: row.get("IsCalculate").unwrap_or(false),
            note: row.get::<&str, _>("Note").map(ToString::to_string),
        });
    }

    Ok(result)
}

/// Looks up an account using `[emsflow].[dbo].[Account]` for credentials and
/// `[Ezequotepersonalmanagement].[dbo].[NhanVien]` (with `emsflow` fallback) for HR profile, `GroupLeader`, `MaNhom`, and role.
pub async fn find_hrm_account(
    hrm_pool: &MssqlPool,
    login_input: &str,
) -> Result<Option<UserRecord>> {
    let mut conn = hrm_pool.get().await?;
    let sql = r#"
        SELECT TOP (1)
            a.ID AS account_id,
            a.UserID AS user_id,
            a.MaNV AS ma_nv,
            a.Password AS password_hash_or_plain,
            CAST(ISNULL(a.Status, 0) AS BIT) AS status,
            COALESCE(
                NULLIF(LTRIM(RTRIM(pnv.TenEng)), ''),
                NULLIF(LTRIM(RTRIM(pnv.TenNV)), ''),
                NULLIF(LTRIM(RTRIM(nv.TenEng)), ''),
                NULLIF(LTRIM(RTRIM(nv.TenNV)), ''),
                a.UserID
            ) AS ten_nv,
            COALESCE(NULLIF(LTRIM(RTRIM(pnv.Email)), ''), NULLIF(LTRIM(RTRIM(nv.Email)), '')) AS email,
            COALESCE(
                NULLIF(LTRIM(RTRIM(pnv.MaBoPhan)), ''),
                NULLIF(LTRIM(RTRIM(nv.MaBoPhan)), ''),
                NULLIF(LTRIM(RTRIM(a.BoPhanLogIn)), '')
            ) AS department_code,
            COALESCE(pbp.TenBoPhan, bp.TenBoPhan) AS department,
            COALESCE(NULLIF(LTRIM(RTRIM(pnv.MaNhom)), ''), NULLIF(LTRIM(RTRIM(nv.MaNhom)), '')) AS group_code,
            CAST(ISNULL(pnv.GroupLeader, ISNULL(nv.GroupLeader, 0)) AS BIT) AS group_leader,
            CASE
                WHEN LOWER(ISNULL(r.name, '')) LIKE '%admin%'
                  OR LOWER(ISNULL(r.name, '')) LIKE '%hr%'
                  OR UPPER(COALESCE(NULLIF(LTRIM(RTRIM(pnv.MaBoPhan)), ''), NULLIF(LTRIM(RTRIM(a.BoPhanLogIn)), ''), '')) = 'HR'
                THEN ISNULL(r.name, 'HR')
                WHEN ISNULL(pnv.GroupLeader, 0) = 1
                  OR UPPER(ISNULL(pnv.MaChucVu, '')) IN ('LD', 'LEADER', 'MGR', 'MANAGER')
                  OR LOWER(ISNULL(r.name, '')) LIKE '%leader%'
                  OR LOWER(ISNULL(r.name, '')) LIKE '%manager%'
                THEN 'Leader'
                ELSE ISNULL(r.name, 'Employee')
            END AS role
        FROM [emsflow].[dbo].[Account] a
        LEFT JOIN [Ezequotepersonalmanagement].[dbo].[NhanVien] pnv
            ON pnv.MaNV = a.MaNV
        LEFT JOIN [Ezequotepersonalmanagement].[dbo].[BoPhan] pbp
            ON pbp.MaBoPhan = pnv.MaBoPhan
        LEFT JOIN [emsflow].[dbo].[NhanVien] nv
            ON nv.MaNV = a.MaNV
        LEFT JOIN [emsflow].[dbo].[BoPhan] bp
            ON bp.MaBoPhan = nv.MaBoPhan
        LEFT JOIN [emsflow].[dbo].[roles] r
            ON r.id = nv.MaChucVu
        WHERE a.UserID = @P1
           OR a.MaNV = @P1
           OR LOWER(pnv.Email) = LOWER(@P1)
           OR LOWER(nv.Email) = LOWER(@P1)
    "#;

    let mut query = Query::new(sql);
    query.bind(login_input);

    let rows = query.query(&mut conn).await?.into_first_result().await?;
    if let Some(row) = rows.into_iter().next() {
        let account_id: i32 = row.get("account_id").context("Missing account_id")?;
        let user_id = row
            .get::<&str, _>("user_id")
            .unwrap_or_default()
            .trim()
            .to_string();
        let ma_nv = row
            .get::<&str, _>("ma_nv")
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let ten_nv = row
            .get::<&str, _>("ten_nv")
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| user_id.clone());

        return Ok(Some(UserRecord {
            user: UserInfo {
                id: account_id,
                username: user_id,
                full_name: ten_nv,
                email: row.get::<&str, _>("email").map(ToString::to_string),
                ma_nv,
                role: row.get::<&str, _>("role").unwrap_or("Employee").to_string(),
                department: row.get::<&str, _>("department").map(ToString::to_string),
                department_code: row.get::<&str, _>("department_code").map(ToString::to_string),
                group_code: row.get::<&str, _>("group_code").map(ToString::to_string),
                group_leader: row.get("group_leader").unwrap_or(false),
            },
            password_hash: row
                .get::<&str, _>("password_hash_or_plain")
                .unwrap_or_default()
                .to_string(),
            is_active: row.get("status").unwrap_or(false),
        }));
    }

    Ok(None)
}

/// Fetches all active `MaNV`s managed by a leader via `ParentID` tree or `MaNhom` (or `MaBoPhan` fallback)
/// in `[Ezequotepersonalmanagement].[dbo].[NhanVien]`.
pub async fn fetch_team_ma_nvs(
    hrm_pool: &MssqlPool,
    own_ma_nv: Option<&str>,
    group_code: Option<&str>,
    department_code: Option<&str>,
) -> Result<Vec<String>> {
    let mut conn = hrm_pool.get().await?;
    let mut list = Vec::new();
    let own = own_ma_nv.map(str::trim).filter(|s| !s.is_empty());
    if let Some(m) = own {
        list.push(m.to_string());
    }

    let grp = group_code.map(str::trim).filter(|s| !s.is_empty());
    let dept = department_code.map(str::trim).filter(|s| !s.is_empty());

    let sql = r#"
        SELECT DISTINCT LTRIM(RTRIM(nv.MaNV)) AS MaNV
        FROM [Ezequotepersonalmanagement].[dbo].[NhanVien] nv
        WHERE ISNULL(nv.IsDelete, 0) = 0
          AND nv.MaNV IS NOT NULL
          AND (
              (@P1 IS NOT NULL AND nv.ParentID IN (
                  SELECT ID FROM [Ezequotepersonalmanagement].[dbo].[NhanVien] WHERE MaNV = @P1
              ))
              OR (@P2 IS NOT NULL AND nv.MaNhom = @P2)
              OR (@P1 IS NULL AND @P2 IS NULL AND @P3 IS NOT NULL AND nv.MaBoPhan = @P3)
          )
    "#;

    let mut query = Query::new(sql);
    query.bind(own);
    query.bind(grp);
    query.bind(dept);
    let rows = query.query(&mut conn).await?.into_first_result().await?;
    for row in rows {
        if let Some(ma) = row
            .get::<&str, _>("MaNV")
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            if !list.iter().any(|x| x.eq_ignore_ascii_case(ma)) {
                list.push(ma.to_string());
            }
        }
    }
    Ok(list)
}

/// Fetches detailed employee + account profiles from `Ezequotepersonalmanagement.dbo.NhanVien` + `emsflow.dbo.Account`.
pub async fn fetch_account_profiles(
    hrm_pool: &MssqlPool,
    ma_nv_filter: Option<&str>,
) -> Result<Vec<AccountProfile>> {
    let mut conn = hrm_pool.get().await?;
    let sql = r#"
        SELECT
            a.ID AS account_id,
            NULLIF(LTRIM(RTRIM(a.UserID)), '') AS user_id,
            LTRIM(RTRIM(pnv.MaNV)) AS ma_nv,
            COALESCE(NULLIF(LTRIM(RTRIM(pnv.TenNV)), ''), LTRIM(RTRIM(pnv.MaNV))) AS ten_nv,
            NULLIF(LTRIM(RTRIM(pnv.TenEng)), '') AS ten_eng,
            NULLIF(LTRIM(RTRIM(pnv.Email)), '') AS email,
            NULLIF(LTRIM(RTRIM(pnv.EzequoteEmail)), '') AS ezequote_email,
            NULLIF(LTRIM(RTRIM(pnv.SoDT)), '') AS phone,
            NULLIF(LTRIM(RTRIM(pnv.MaBoPhan)), '') AS department_code,
            pbp.TenBoPhan AS department,
            NULLIF(LTRIM(RTRIM(pnv.MaNhom)), '') AS group_code,
            NULLIF(LTRIM(RTRIM(pnv.MaChucVu)), '') AS position_code,
            NULLIF(LTRIM(RTRIM(pnv.VP)), '') AS office,
            NULLIF(LTRIM(RTRIM(pnv.TeamFormFill)), '') AS team_form_fill,
            NULLIF(LTRIM(RTRIM(pnv.OfficeFormFill)), '') AS office_form_fill,
            CONVERT(NVARCHAR(10), pnv.NgayBatDau, 23) AS start_date,
            CAST(ISNULL(pnv.GroupLeader, 0) AS BIT) AS group_leader,
            CASE
                WHEN LOWER(ISNULL(r.name, '')) LIKE '%admin%'
                  OR LOWER(ISNULL(r.name, '')) LIKE '%hr%'
                  OR UPPER(ISNULL(pnv.MaBoPhan, '')) = 'HR'
                THEN ISNULL(r.name, 'HR')
                WHEN ISNULL(pnv.GroupLeader, 0) = 1
                  OR UPPER(ISNULL(pnv.MaChucVu, '')) IN ('LD', 'LEADER', 'MGR', 'MANAGER')
                  OR LOWER(ISNULL(r.name, '')) LIKE '%leader%'
                  OR LOWER(ISNULL(r.name, '')) LIKE '%manager%'
                THEN 'Leader'
                ELSE ISNULL(r.name, 'Employee')
            END AS role,
            CAST(ISNULL(a.Status, 0) AS BIT) AS status
        FROM [Ezequotepersonalmanagement].[dbo].[NhanVien] pnv
        LEFT JOIN [emsflow].[dbo].[Account] a
            ON a.MaNV = pnv.MaNV
        LEFT JOIN [Ezequotepersonalmanagement].[dbo].[BoPhan] pbp
            ON pbp.MaBoPhan = pnv.MaBoPhan
        LEFT JOIN [emsflow].[dbo].[NhanVien] nv
            ON nv.MaNV = pnv.MaNV
        LEFT JOIN [emsflow].[dbo].[roles] r
            ON r.id = nv.MaChucVu
        WHERE ISNULL(pnv.IsDelete, 0) = 0
          AND pnv.MaNV IS NOT NULL
          AND LTRIM(RTRIM(pnv.MaNV)) <> ''
          AND (@P1 IS NULL OR LTRIM(RTRIM(pnv.MaNV)) = @P1)
        ORDER BY pnv.MaNV ASC
    "#;

    let mut query = Query::new(sql);
    query.bind(ma_nv_filter);
    let rows = query.query(&mut conn).await?.into_first_result().await?;
    let mut result = Vec::with_capacity(rows.len());

    for row in rows {
        let ma_nv = row
            .get::<&str, _>("ma_nv")
            .unwrap_or_default()
            .to_string();
        let ten_nv = row
            .get::<&str, _>("ten_nv")
            .unwrap_or(&ma_nv)
            .to_string();

        result.push(AccountProfile {
            account_id: row.get("account_id"),
            user_id: row.get::<&str, _>("user_id").map(ToString::to_string),
            ma_nv,
            ten_nv,
            ten_eng: row.get::<&str, _>("ten_eng").map(ToString::to_string),
            email: row.get::<&str, _>("email").map(ToString::to_string),
            ezequote_email: row.get::<&str, _>("ezequote_email").map(ToString::to_string),
            phone: row.get::<&str, _>("phone").map(ToString::to_string),
            department_code: row.get::<&str, _>("department_code").map(ToString::to_string),
            department: row.get::<&str, _>("department").map(ToString::to_string),
            group_code: row.get::<&str, _>("group_code").map(ToString::to_string),
            position_code: row.get::<&str, _>("position_code").map(ToString::to_string),
            office: row.get::<&str, _>("office").map(ToString::to_string),
            team_form_fill: row.get::<&str, _>("team_form_fill").map(ToString::to_string),
            office_form_fill: row.get::<&str, _>("office_form_fill").map(ToString::to_string),
            start_date: row.get::<&str, _>("start_date").map(ToString::to_string),
            group_leader: row.get("group_leader").unwrap_or(false),
            role: row.get::<&str, _>("role").unwrap_or("Employee").to_string(),
            status: row.get("status").unwrap_or(false),
        });
    }

    Ok(result)
}

/// Updates `emsflow.dbo.Account.Status` for a given `MaNV` (requires UPDATE permission on `emsflow.dbo.Account`).
pub async fn update_account_status(
    hrm_pool: &MssqlPool,
    ma_nv: &str,
    status: bool,
) -> Result<u64> {
    let mut conn = hrm_pool.get().await?;
    let mut query = Query::new(
        "UPDATE [emsflow].[dbo].[Account] SET Status = @P2 WHERE MaNV = @P1",
    );
    query.bind(ma_nv);
    query.bind(status);
    let res = query.execute(&mut conn).await?;
    Ok(res.total())
}

/// Updates `emsflow.dbo.Account.Password` for a given account `ID`.
pub async fn update_account_password(
    hrm_pool: &MssqlPool,
    account_id: i32,
    new_password_hash: &str,
) -> Result<u64> {
    let mut conn = hrm_pool.get().await?;
    let mut query = Query::new(
        "UPDATE [emsflow].[dbo].[Account] SET Password = @P2 WHERE ID = @P1",
    );
    query.bind(account_id);
    query.bind(new_password_hash);
    let res = query.execute(&mut conn).await?;
    Ok(res.total())
}

fn map_hrm_employee_row(row: &tiberius::Row) -> HrmEmployeeRecord {
    HrmEmployeeRecord {
        ma_nv: row.get::<&str, _>("MaNV").unwrap_or_default().trim().to_string(),
        ten_nv: row.get::<&str, _>("TenNV").map(|s| s.trim().to_string()),
        ten_eng: row.get::<&str, _>("TenEng").map(|s| s.trim().to_string()),
        department_code: row.get::<&str, _>("MaBoPhan").map(|s| s.trim().to_string()),
        department: row.get::<&str, _>("TenBoPhan").map(|s| s.trim().to_string()),
        position_code: row.get::<&str, _>("MaChucVu").map(|s| s.trim().to_string()),
        group_code: row.get::<&str, _>("MaNhom").map(|s| s.trim().to_string()),
        office: row.get::<&str, _>("VP").map(|s| s.trim().to_string()),
        team_form_fill: row.get::<&str, _>("TeamFormFill").map(|s| s.trim().to_string()),
        office_form_fill: row.get::<&str, _>("OfficeFormFill").map(|s| s.trim().to_string()),
        email: row.get::<&str, _>("Email").map(|s| s.trim().to_string()),
        ezequote_email: row.get::<&str, _>("EzequoteEmail").map(|s| s.trim().to_string()),
        phone: row.get::<&str, _>("SoDT").map(|s| s.trim().to_string()),
        birth_date: row.get::<NaiveDateTime, _>("NgaySinh").map(|d| d.date()),
        gender: row.get::<bool, _>("GioiTinh"),
        marital_status: row.get::<bool, _>("TinhTrangHonNhan"),
        hometown: row
            .get::<&str, _>("HomeTown")
            .or_else(|| row.get::<&str, _>("QueQuan"))
            .map(|s| s.trim().to_string()),
        id_card: row.get::<&str, _>("SoCMND").map(|s| s.trim().to_string()),
        id_card_date: row.get::<NaiveDateTime, _>("NgayCap").map(|d| d.date()),
        id_card_place: row.get::<&str, _>("NoiCap").map(|s| s.trim().to_string()),
        bank_account: row.get::<&str, _>("SoTaiKhoan").map(|s| s.trim().to_string()),
        tax_code: row.get::<&str, _>("MaSoThueTNCN").map(|s| s.trim().to_string()),
        social_insurance_code: row.get::<&str, _>("MaSoBHXH").map(|s| s.trim().to_string()),
        start_date: row.get::<NaiveDateTime, _>("NgayBatDau").map(|d| d.date()),
        contract_date: row.get::<&str, _>("NgayKyHopDong").map(|s| s.trim().to_string()),
        is_signed_contract: row.get::<bool, _>("IsKyHD"),
        group_leader: row.get::<bool, _>("GroupLeader").unwrap_or(false),
        is_deleted: row.get::<bool, _>("IsDelete").unwrap_or(false),
    }
}

const HRM_EMPLOYEE_SELECT_COLS: &str = r#"
    nv.MaNV,
    nv.TenNV,
    nv.TenEng,
    nv.MaBoPhan,
    bp.TenBoPhan,
    nv.MaChucVu,
    nv.MaNhom,
    nv.VP,
    nv.TeamFormFill,
    nv.OfficeFormFill,
    nv.Email,
    nv.EzequoteEmail,
    nv.SoDT,
    nv.NgaySinh,
    nv.GioiTinh,
    nv.TinhTrangHonNhan,
    nv.HomeTown,
    nv.QueQuan,
    nv.SoCMND,
    nv.NgayCap,
    nv.NoiCap,
    nv.SoTaiKhoan,
    nv.MaSoThueTNCN,
    nv.MaSoBHXH,
    nv.NgayBatDau,
    nv.NgayKyHopDong,
    nv.IsKyHD,
    ISNULL(nv.GroupLeader, 0) AS GroupLeader,
    ISNULL(nv.IsDelete, 0) AS IsDelete
"#;

/// Read-only list of employees from `Ezequotepersonalmanagement.dbo.NhanVien`.
pub async fn fetch_hrm_employees(
    hrm_pool: &MssqlPool,
    ma_nv_filter: Option<&str>,
) -> Result<Vec<HrmEmployeeRecord>> {
    let mut conn = hrm_pool.get().await?;
    let sql = format!(
        r#"
        SELECT {HRM_EMPLOYEE_SELECT_COLS}
        FROM [Ezequotepersonalmanagement].[dbo].[NhanVien] nv
        LEFT JOIN [Ezequotepersonalmanagement].[dbo].[BoPhan] bp
            ON bp.MaBoPhan = nv.MaBoPhan
        WHERE nv.MaNV IS NOT NULL AND LTRIM(RTRIM(nv.MaNV)) <> ''
          AND (@P1 IS NULL OR nv.MaNV = @P1)
        ORDER BY ISNULL(nv.IsDelete, 0) ASC, nv.MaNV ASC
        "#
    );

    let mut query = Query::new(&sql);
    query.bind(ma_nv_filter);
    let rows = query.query(&mut conn).await?.into_first_result().await?;
    Ok(rows.iter().map(map_hrm_employee_row).collect())
}

/// Read-only full employee detail including probation / maternity / resignation periods.
pub async fn fetch_hrm_employee_detail(
    hrm_pool: &MssqlPool,
    ma_nv: &str,
) -> Result<Option<HrmEmployeeDetailResponse>> {
    let mut conn = hrm_pool.get().await?;
    let sql = format!(
        r#"
        SELECT TOP 1 {HRM_EMPLOYEE_SELECT_COLS}
        FROM [Ezequotepersonalmanagement].[dbo].[NhanVien] nv
        LEFT JOIN [Ezequotepersonalmanagement].[dbo].[BoPhan] bp
            ON bp.MaBoPhan = nv.MaBoPhan
        WHERE nv.MaNV = @P1
        "#
    );

    let mut query = Query::new(&sql);
    query.bind(ma_nv);
    let rows = query.query(&mut conn).await?.into_first_result().await?;
    let Some(first) = rows.first() else {
        return Ok(None);
    };
    let employee = map_hrm_employee_row(first);

    let periods_sql = r#"
        SELECT 'probation' AS Kind, TuNgay, DenNgay, CAST(Note AS NVARCHAR(MAX)) AS NoteText
        FROM [Ezequotepersonalmanagement].[dbo].[NhanVienThuViec]
        WHERE MaNV = @P1
        UNION ALL
        SELECT 'maternity' AS Kind, TuNgay, DenNgay, CAST(Note AS NVARCHAR(MAX)) AS NoteText
        FROM [Ezequotepersonalmanagement].[dbo].[NhanVienThaiSan]
        WHERE MaNV = @P1
        UNION ALL
        SELECT 'resigned' AS Kind, TuNgay, DenNgay, CAST(Note AS NVARCHAR(MAX)) AS NoteText
        FROM [Ezequotepersonalmanagement].[dbo].[NhanVienNghiViec]
        WHERE MaNV = @P1
        ORDER BY TuNgay DESC
    "#;
    let mut pq = Query::new(periods_sql);
    pq.bind(ma_nv);
    let p_rows = pq.query(&mut conn).await?.into_first_result().await?;
    let periods = p_rows
        .iter()
        .map(|r| HrmPeriodNote {
            kind: r.get::<&str, _>("Kind").unwrap_or_default().to_string(),
            from_date: r.get::<NaiveDateTime, _>("TuNgay").map(|d| d.date()),
            to_date: r.get::<NaiveDateTime, _>("DenNgay").map(|d| d.date()),
            note: r.get::<&str, _>("NoteText").map(|s| s.trim().to_string()),
        })
        .collect();

    Ok(Some(HrmEmployeeDetailResponse { employee, periods }))
}

/// Read-only monthly leave & timesheet summary from `tblFinalsChamCong`, `BangChamCong`, and `BangChamCongChiTiet`.
pub async fn fetch_hrm_monthly(
    hrm_pool: &MssqlPool,
    year: i32,
    month: i32,
    ma_nv_filter: Option<&str>,
) -> Result<HrmMonthlyResponse> {
    let mut conn = hrm_pool.get().await?;

    let meta_sql = r#"
        SELECT TOP 1 ID, NgayCongChuan, DaChot, NgayTao, NguoiTao
        FROM [Ezequotepersonalmanagement].[dbo].[BangChamCong]
        WHERE Nam = @P1 AND Thang = @P2
        ORDER BY ID DESC
    "#;
    let mut mq = Query::new(meta_sql);
    mq.bind(year);
    mq.bind(month);
    let meta_rows = mq.query(&mut conn).await?.into_first_result().await?;

    let (bang_id, meta) = if let Some(m) = meta_rows.first() {
        (
            m.get::<i32, _>("ID"),
            HrmMonthlyMeta {
                month,
                year,
                standard_work_days: m.get::<i32, _>("NgayCongChuan"),
                is_closed: m.get::<bool, _>("DaChot"),
                created_at: m.get::<NaiveDateTime, _>("NgayTao"),
                created_by: m.get::<&str, _>("NguoiTao").map(|s| s.trim().to_string()),
            },
        )
    } else {
        (
            None,
            HrmMonthlyMeta {
                month,
                year,
                standard_work_days: None,
                is_closed: None,
                created_at: None,
                created_by: None,
            },
        )
    };

    let sql = r#"
        SELECT
            f.MaCC,
            f.MaNV,
            nv.TenNV,
            nv.TenEng,
            bp.TenBoPhan,
            nv.MaNhom,
            nv.VP,
            TRY_CAST(f.Thang AS INT) AS ThangInt,
            TRY_CAST(f.Nam AS INT) AS NamInt,
            f.PhepConLaiThangTruoc,
            f.SoNgayNghi,
            f.SoNgayNghiTruLuong,
            f.PhepConLaiThangNay,
            f.DiTre,
            f.VeSom,
            f.TimeGoOut,
            f.DateOTCuoiTuan,
            f.SoLanNghiUrgentThangTruoc,
            f.SoLanNghiUrgentThangNay,
            CAST(f.GhiChu AS NVARCHAR(MAX)) AS GhiChuText,
            f.IsLock,
            bc.DuLieu,
            bc.NgayCapNhat
        FROM [Ezequotepersonalmanagement].[dbo].[tblFinalsChamCong] f
        LEFT JOIN [Ezequotepersonalmanagement].[dbo].[NhanVien] nv
            ON nv.MaNV = f.MaNV
        LEFT JOIN [Ezequotepersonalmanagement].[dbo].[BoPhan] bp
            ON bp.MaBoPhan = nv.MaBoPhan
        LEFT JOIN [Ezequotepersonalmanagement].[dbo].[BangChamCongChiTiet] bc
            ON bc.BangChamCongID = @P3 AND bc.MaNV = f.MaNV
        WHERE ISNULL(f.IsDelete, 0) = 0
          AND TRY_CAST(f.Nam AS INT) = @P1
          AND TRY_CAST(f.Thang AS INT) = @P2
          AND (@P4 IS NULL OR f.MaNV = @P4)
        ORDER BY f.MaNV ASC
    "#;

    let mut query = Query::new(sql);
    query.bind(year);
    query.bind(month);
    query.bind(bang_id);
    query.bind(ma_nv_filter);
    let rows = query.query(&mut conn).await?.into_first_result().await?;

    let records = rows
        .iter()
        .map(|r| HrmMonthlyRecord {
            ma_cc: r.get::<i32, _>("MaCC").unwrap_or(0),
            ma_nv: r.get::<&str, _>("MaNV").unwrap_or_default().trim().to_string(),
            ten_nv: r.get::<&str, _>("TenNV").map(|s| s.trim().to_string()),
            ten_eng: r.get::<&str, _>("TenEng").map(|s| s.trim().to_string()),
            department: r.get::<&str, _>("TenBoPhan").map(|s| s.trim().to_string()),
            group_code: r.get::<&str, _>("MaNhom").map(|s| s.trim().to_string()),
            office: r.get::<&str, _>("VP").map(|s| s.trim().to_string()),
            month: r.get::<i32, _>("ThangInt").unwrap_or(month),
            year: r.get::<i32, _>("NamInt").unwrap_or(year),
            prev_leave_balance: r.get::<f64, _>("PhepConLaiThangTruoc"),
            days_off: r.get::<f64, _>("SoNgayNghi"),
            unpaid_days_off: r.get::<f64, _>("SoNgayNghiTruLuong"),
            remaining_leave: r.get::<f64, _>("PhepConLaiThangNay"),
            late_minutes: r.get::<f64, _>("DiTre"),
            early_leave_minutes: r.get::<f64, _>("VeSom"),
            go_out_hours: r.get::<f64, _>("TimeGoOut"),
            weekend_ot_days: r.get::<f64, _>("DateOTCuoiTuan"),
            prev_urgent_count: r.get::<i32, _>("SoLanNghiUrgentThangTruoc"),
            current_urgent_count: r.get::<i32, _>("SoLanNghiUrgentThangNay"),
            note: r
                .get::<&str, _>("GhiChuText")
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            is_locked: r.get::<i32, _>("IsLock"),
            timesheet_json: r.get::<&str, _>("DuLieu").map(ToString::to_string),
            timesheet_updated_at: r.get::<NaiveDateTime, _>("NgayCapNhat"),
        })
        .collect();

    Ok(HrmMonthlyResponse { meta, records })
}

/// Read-only overtime registrations from `tblRegOT`.
pub async fn fetch_hrm_overtime(
    hrm_pool: &MssqlPool,
    year: i32,
    month: i32,
    ma_nv_filter: Option<&str>,
) -> Result<Vec<HrmOvertimeRecord>> {
    let mut conn = hrm_pool.get().await?;
    let sql = r#"
        SELECT
            ot.uuid,
            ot.MaNV,
            nv.TenNV,
            nv.TenEng,
            bp.TenBoPhan,
            nv.MaNhom,
            nv.VP,
            ot.NgayOT,
            TRY_CAST(ot.Thang AS INT) AS ThangInt,
            TRY_CAST(ot.Nam AS INT) AS NamInt,
            ISNULL(ot.TrangThai, 0) AS TrangThai
        FROM [Ezequotepersonalmanagement].[dbo].[tblRegOT] ot
        LEFT JOIN [Ezequotepersonalmanagement].[dbo].[NhanVien] nv
            ON nv.MaNV = ot.MaNV
        LEFT JOIN [Ezequotepersonalmanagement].[dbo].[BoPhan] bp
            ON bp.MaBoPhan = nv.MaBoPhan
        WHERE TRY_CAST(ot.Nam AS INT) = @P1
          AND TRY_CAST(ot.Thang AS INT) = @P2
          AND (@P3 IS NULL OR ot.MaNV = @P3)
        ORDER BY ot.NgayOT DESC, ot.MaNV ASC
    "#;

    let mut query = Query::new(sql);
    query.bind(year);
    query.bind(month);
    query.bind(ma_nv_filter);
    let rows = query.query(&mut conn).await?.into_first_result().await?;

    Ok(rows
        .iter()
        .filter_map(|r| {
            let ot_date = r.get::<NaiveDateTime, _>("NgayOT")?.date();
            Some(HrmOvertimeRecord {
                uuid: r.get::<&str, _>("uuid").unwrap_or_default().to_string(),
                ma_nv: r.get::<&str, _>("MaNV").unwrap_or_default().trim().to_string(),
                ten_nv: r.get::<&str, _>("TenNV").map(|s| s.trim().to_string()),
                ten_eng: r.get::<&str, _>("TenEng").map(|s| s.trim().to_string()),
                department: r.get::<&str, _>("TenBoPhan").map(|s| s.trim().to_string()),
                group_code: r.get::<&str, _>("MaNhom").map(|s| s.trim().to_string()),
                office: r.get::<&str, _>("VP").map(|s| s.trim().to_string()),
                ot_date,
                month: r.get::<i32, _>("ThangInt").unwrap_or(month),
                year: r.get::<i32, _>("NamInt").unwrap_or(year),
                approved: r.get::<bool, _>("TrangThai").unwrap_or(false),
            })
        })
        .collect())
}

/// Read-only monthly timesheet calculation from our new `ChamCongDB.dbo.tblChamCong`
/// minus approved `tblFormFill` leave days (computed in memory, never persisted).
pub async fn fetch_hrm_timesheet(
    chamcong_pool: &MssqlPool,
    hrm_pool: &MssqlPool,
    year: i32,
    month: i32,
    ma_nv_filter: Option<&str>,
) -> Result<HrmTimesheetResponse> {
    let mut hrm_conn = hrm_pool.get().await?;
    let meta_sql = r#"
        SELECT TOP 1 NgayCongChuan, DaChot
        FROM [Ezequotepersonalmanagement].[dbo].[BangChamCong]
        WHERE Nam = @P1 AND Thang = @P2
        ORDER BY ID DESC
    "#;
    let mut mq = Query::new(meta_sql);
    mq.bind(year);
    mq.bind(month);
    let meta_rows = mq.query(&mut hrm_conn).await?.into_first_result().await?;
    let (standard_work_days, is_closed) = if let Some(m) = meta_rows.first() {
        (m.get::<i32, _>("NgayCongChuan"), m.get::<bool, _>("DaChot"))
    } else {
        (None, None)
    };

    // Lookup TenNV, TenEng, Department, Group, Office from NhanVien (read-only)
    let emp_sql = r#"
        SELECT nv.MaNV, nv.TenNV, nv.TenEng, bp.TenBoPhan, nv.MaNhom, nv.VP
        FROM [Ezequotepersonalmanagement].[dbo].[NhanVien] nv
        LEFT JOIN [Ezequotepersonalmanagement].[dbo].[BoPhan] bp
            ON bp.MaBoPhan = nv.MaBoPhan
        WHERE nv.MaNV IS NOT NULL
    "#;
    let emp_rows = Query::new(emp_sql)
        .query(&mut hrm_conn)
        .await?
        .into_first_result()
        .await?;
    let mut emp_map: std::collections::HashMap<
        String,
        (
            Option<String>,
            Option<String>,
            Option<String>,
            Option<String>,
            Option<String>,
        ),
    > = std::collections::HashMap::with_capacity(emp_rows.len());
    for er in emp_rows {
        if let Some(ma) = er.get::<&str, _>("MaNV").map(|s| s.trim().to_uppercase()) {
            emp_map.insert(
                ma,
                (
                    er.get::<&str, _>("TenNV").map(|s| s.trim().to_string()),
                    er.get::<&str, _>("TenEng").map(|s| s.trim().to_string()),
                    er.get::<&str, _>("TenBoPhan").map(|s| s.trim().to_string()),
                    er.get::<&str, _>("MaNhom").map(|s| s.trim().to_string()),
                    er.get::<&str, _>("VP").map(|s| s.trim().to_string()),
                ),
            );
        }
    }

    let mut merged: std::collections::BTreeMap<String, HrmTimesheetRow> =
        std::collections::BTreeMap::new();

    // 1. Read from our new ChamCongDB.dbo.tblChamCong (camera + synced forms)
    let mut cc_conn = chamcong_pool.get().await?;
    let sql = r#"
        SELECT
            MaNV,
            MAX(TenNV) AS TenNV,
            MAX(Team) AS Team,
            MAX(Office) AS Office,
            COUNT(*) AS TotalDaysRecorded,
            SUM(CASE WHEN AttendanceStatus = 'PRESENT' THEN 1 ELSE 0 END) AS OnTimeDays,
            SUM(CASE WHEN AttendanceStatus IN ('LATE', 'EARLY_LEAVE', 'LATE_AND_EARLY') THEN 1 ELSE 0 END) AS LateOrEarlyDays,
            SUM(CASE WHEN AttendanceStatus = 'MISSING_CHECKOUT' THEN 1 ELSE 0 END) AS MissingCheckoutDays,
            CAST(ISNULL(SUM(WorkDayValue), 0) AS FLOAT) AS TotalWorkDays,
            CAST(ISNULL(SUM(WorkedHours), 0) AS FLOAT) AS TotalWorkedHours,
            CAST(ISNULL(SUM(TotalDayOff), 0) AS FLOAT) AS TotalLeaveDays,
            ISNULL(SUM(LateMinutes), 0) AS TotalLateMinutes,
            ISNULL(SUM(EarlyLeaveMinutes), 0) AS TotalEarlyMinutes,
            CAST(ISNULL(SUM(DayOT), 0) AS FLOAT) AS TotalOtDays
        FROM dbo.tblChamCong
        WHERE [Year] = @P1
          AND [Month] = @P2
          AND (@P3 IS NULL OR MaNV = @P3)
        GROUP BY MaNV
        ORDER BY MaNV ASC
    "#;

    let mut query = Query::new(sql);
    query.bind(year);
    query.bind(month);
    query.bind(ma_nv_filter);
    let rows = query.query(&mut cc_conn).await?.into_first_result().await?;

    for r in rows {
        let ma_nv = r.get::<&str, _>("MaNV").unwrap_or_default().trim().to_string();
        let key = ma_nv.to_uppercase();
        let cc_work_days = r.get::<f64, _>("TotalWorkDays").unwrap_or(0.0);
        let (emp_ten, ten_eng, department, emp_team, emp_office) = emp_map
            .get(&key)
            .cloned()
            .unwrap_or((None, None, None, None, None));

        merged.insert(
            key,
            HrmTimesheetRow {
                ma_nv,
                ten_nv: r.get::<&str, _>("TenNV").map(|s| s.trim().to_string()).or(emp_ten),
                ten_eng,
                department,
                team: r.get::<&str, _>("Team").map(|s| s.trim().to_string()).or(emp_team),
                office: r.get::<&str, _>("Office").map(|s| s.trim().to_string()).or(emp_office),
                total_days_recorded: r.get::<i32, _>("TotalDaysRecorded").unwrap_or(0),
                on_time_days: r.get::<i32, _>("OnTimeDays").unwrap_or(0),
                late_or_early_days: r.get::<i32, _>("LateOrEarlyDays").unwrap_or(0),
                missing_checkout_days: r.get::<i32, _>("MissingCheckoutDays").unwrap_or(0),
                total_work_days: cc_work_days,
                total_worked_hours: r.get::<f64, _>("TotalWorkedHours").unwrap_or(0.0),
                total_leave_days: r.get::<f64, _>("TotalLeaveDays").unwrap_or(0.0),
                form_leave_days: 0.0,
                holiday_days: 0.0,
                actual_work_days: cc_work_days,
                total_late_minutes: r.get::<i32, _>("TotalLateMinutes").unwrap_or(0),
                total_early_minutes: r.get::<i32, _>("TotalEarlyMinutes").unwrap_or(0),
                total_ot_days: r.get::<f64, _>("TotalOtDays").unwrap_or(0.0),
                sheet_work_days: None,
                sheet_off_days: None,
                sheet_note: None,
                sheet_days: None,
                form_leave_dates: Vec::new(),
                form_leave_details: Vec::new(),
                ot_valid_days: Vec::new(),
                ot_missing_scan_days: Vec::new(),
                ot_unregistered_weekend_days: Vec::new(),
            },
        );
    }

    // 2. Build daily calendar array (1..days_in_month) from tblChamCong + tblHolidays + weekend OFF
    let days_in_month: u32 = if NaiveDate::from_ymd_opt(year, month as u32, 1).is_some() {
        let next_m = if month == 12 {
            NaiveDate::from_ymd_opt(year + 1, 1, 1)
        } else {
            NaiveDate::from_ymd_opt(year, (month + 1) as u32, 1)
        };
        next_m
            .and_then(|d| d.pred_opt())
            .map(|d| d.day())
            .unwrap_or(30)
    } else {
        30
    };

    let holidays = fetch_holidays(chamcong_pool, hrm_pool, year)
        .await
        .unwrap_or_default();
    let month_paid_holidays: std::collections::HashSet<u32> = holidays
        .into_iter()
        .filter(|h| h.is_paid && h.holiday_date.month() == month as u32)
        .map(|h| h.holiday_date.day())
        .collect();

    let daily_sql = r#"
        SELECT
            MaNV,
            DAY(WorkDate) AS DayNum,
            CAST(ISNULL(WorkDayValue, 0) AS FLOAT) AS WorkDayValue,
            AttendanceStatus
        FROM dbo.tblChamCong
        WHERE [Year] = @P1
          AND [Month] = @P2
          AND (@P3 IS NULL OR MaNV = @P3)
    "#;
    let mut dq = Query::new(daily_sql);
    dq.bind(year);
    dq.bind(month);
    dq.bind(ma_nv_filter);
    let daily_rows = dq.query(&mut cc_conn).await?.into_first_result().await?;

    let mut daily_map: std::collections::HashMap<
        String,
        std::collections::HashMap<u32, (f64, String)>,
    > = std::collections::HashMap::new();
    for dr in daily_rows {
        let ma = dr.get::<&str, _>("MaNV").unwrap_or_default().trim().to_uppercase();
        let day_num = dr.get::<i32, _>("DayNum").unwrap_or(0) as u32;
        let val = dr.get::<f64, _>("WorkDayValue").unwrap_or(0.0);
        let status = dr
            .get::<&str, _>("AttendanceStatus")
            .unwrap_or_default()
            .trim()
            .to_string();
        if !ma.is_empty() && day_num >= 1 && day_num <= days_in_month {
            daily_map.entry(ma).or_default().insert(day_num, (val, status));
        }
    }

    for (key, row) in merged.iter_mut() {
        let emp_days = daily_map.get(key);
        let mut cal = Vec::with_capacity(days_in_month as usize);
        let mut paid_hol_count = 0.0_f64;
        for d in 1..=days_in_month {
            if let Some((val, status)) = emp_days.and_then(|m| m.get(&d)) {
                if status == "ON_LEAVE" {
                    cal.push("L".to_string());
                } else if (*val - 1.0).abs() < 0.01 {
                    cal.push("1".to_string());
                } else if *val > 0.0 {
                    cal.push(format!("{val:.2}").trim_end_matches('0').trim_end_matches('.').to_string());
                } else if status == "MISSING_CHECKOUT" {
                    cal.push("!".to_string());
                } else {
                    cal.push("0".to_string());
                }
            } else if month_paid_holidays.contains(&d) {
                let is_weekend = NaiveDate::from_ymd_opt(year, month as u32, d)
                    .map(|dt| matches!(dt.weekday(), chrono::Weekday::Sat | chrono::Weekday::Sun))
                    .unwrap_or(false);
                if !is_weekend {
                    paid_hol_count += 1.0;
                }
                cal.push("Lễ".to_string());
            } else {
                let is_weekend = NaiveDate::from_ymd_opt(year, month as u32, d)
                    .map(|dt| matches!(dt.weekday(), chrono::Weekday::Sat | chrono::Weekday::Sun))
                    .unwrap_or(false);
                cal.push(if is_weekend { "OFF".to_string() } else { "".to_string() });
            }
        }
        row.holiday_days = paid_hol_count;
        row.sheet_days = Some(cal);
    }

    // 3. Subtract approved tblFormFill leave days in memory (read-only, never persisted)
    if let Some(month_start) = NaiveDate::from_ymd_opt(year, month as u32, 1) {
        let next_month_start = if month == 12 {
            NaiveDate::from_ymd_opt(year + 1, 1, 1)
        } else {
            NaiveDate::from_ymd_opt(year, (month + 1) as u32, 1)
        };
        if let Some(month_end) = next_month_start.and_then(|d| d.pred_opt()) {
            let forms = fetch_approved_forms(hrm_pool, Some(month_start), Some(month_end), ma_nv_filter).await?;
            let mut form_leave_map: std::collections::HashMap<String, f64> =
                std::collections::HashMap::new();
            let mut form_day_map: std::collections::HashMap<String, std::collections::BTreeMap<u32, f64>> =
                std::collections::HashMap::new();
            let mut form_detail_map: std::collections::HashMap<String, Vec<HrmLeaveFormItem>> =
                std::collections::HashMap::new();
            for form in forms {
                if form.total_day_off <= 0.0 {
                    continue;
                }
                let f_start = form.from_date.date();
                let f_end = form.to_date.date();
                let total_span = ((f_end - f_start).num_days().max(0) + 1) as f64;
                let per_day = form.total_day_off / total_span;
                let overlap_start = f_start.max(month_start);
                let overlap_end = f_end.min(month_end);
                if overlap_end >= overlap_start {
                    let overlap_days = ((overlap_end - overlap_start).num_days() + 1) as f64;
                    let month_fraction = form.total_day_off * (overlap_days / total_span);
                    let key = form.ma_nv.trim().to_uppercase();
                    *form_leave_map.entry(key.clone()).or_insert(0.0) += month_fraction;
                    form_detail_map
                        .entry(key.clone())
                        .or_default()
                        .push(HrmLeaveFormItem {
                            form_id: form.id,
                            from_date: f_start,
                            to_date: f_end,
                            servive: form.servive.clone(),
                            session: form.session.clone(),
                            days_off: (month_fraction * 100.0).round() / 100.0,
                            approver: form.approver.clone(),
                        });
                    let day_entry = form_day_map.entry(key).or_default();
                    let mut d = overlap_start;
                    while d <= overlap_end {
                        *day_entry.entry(d.day()).or_insert(0.0) += per_day;
                        let Some(next_d) = d.succ_opt() else { break };
                        d = next_d;
                    }
                }
            }
            for (key, row) in merged.iter_mut() {
                let form_leave = form_leave_map.get(key).copied().unwrap_or(0.0);
                let rounded_leave = (form_leave * 100.0).round() / 100.0;
                row.form_leave_days = rounded_leave;
                // actual_work_days = camera work days; total_work_days = actual_work_days + paid leave + paid holidays
                row.total_work_days = ((row.actual_work_days + rounded_leave + row.holiday_days)
                    * 100.0)
                    .round()
                    / 100.0;
                if let Some(days) = form_day_map.get(key) {
                    row.form_leave_dates = days
                        .iter()
                        .map(|(&day, &days_off)| HrmDayLeaveTag {
                            day,
                            days_off: (days_off * 100.0).round() / 100.0,
                        })
                        .collect();
                }
                if let Some(details) = form_detail_map.get_mut(key) {
                    details.sort_by_key(|item| item.from_date);
                    row.form_leave_details = details.clone();
                }
            }
        }
    }

    // 4. Cross-check OT registrations (tblRegOT TrangThai=1) against camera scans
    if let Ok(reg_ots) = fetch_hrm_overtime(hrm_pool, year, month, ma_nv_filter).await {
        let mut reg_ot_map: std::collections::HashMap<String, std::collections::BTreeSet<u32>> =
            std::collections::HashMap::new();
        for ot in reg_ots {
            if ot.approved {
                reg_ot_map
                    .entry(ot.ma_nv.trim().to_uppercase())
                    .or_default()
                    .insert(ot.ot_date.day());
            }
        }

        for (key, row) in merged.iter_mut() {
            let emp_days = daily_map.get(key);
            let reg_days = reg_ot_map.get(key);
            let mut valid_ot = Vec::new();
            let mut missing_scan = Vec::new();
            let mut unreg_weekend = Vec::new();

            for d in 1..=days_in_month {
                let has_scan = emp_days.map(|m| m.contains_key(&d)).unwrap_or(false);
                let has_ot = reg_days.map(|s| s.contains(&d)).unwrap_or(false);
                let is_weekend = NaiveDate::from_ymd_opt(year, month as u32, d)
                    .map(|dt| matches!(dt.weekday(), chrono::Weekday::Sat | chrono::Weekday::Sun))
                    .unwrap_or(false);

                if has_ot && has_scan {
                    valid_ot.push(d);
                } else if has_ot && !has_scan {
                    missing_scan.push(d);
                } else if !has_ot && has_scan && is_weekend {
                    unreg_weekend.push(d);
                }
            }

            if !valid_ot.is_empty() {
                row.total_ot_days = valid_ot.len() as f64;
            }
            row.ot_valid_days = valid_ot;
            row.ot_missing_scan_days = missing_scan;
            row.ot_unregistered_weekend_days = unreg_weekend;
        }
    }

    Ok(HrmTimesheetResponse {
        month,
        year,
        standard_work_days,
        is_closed,
        rows: merged.into_values().collect(),
    })
}

pub enum EmployeeAvatar {
    Bytes(Vec<u8>),
    RedirectUrl(String),
}

/// Read-only avatar lookup from `NhanVien.Image` / `NhanVien.HinhAnh` or `tblCameraPerson.AvatarUrl`.
pub async fn fetch_employee_avatar(
    hrm_pool: &MssqlPool,
    chamcong_pool: &MssqlPool,
    ma_nv: &str,
) -> Result<Option<EmployeeAvatar>> {
    let mut hrm_conn = hrm_pool.get().await?;
    let mut q = Query::new(
        r#"
        SELECT TOP 1
            nv.[Image],
            CAST(nv.HinhAnh AS NVARCHAR(MAX)) AS HinhAnhText,
            NULLIF(LTRIM(RTRIM(nv.TenEng)), '') AS TenEng,
            NULLIF(LTRIM(RTRIM(nv.MaBoPhan)), '') AS MaBoPhan,
            NULLIF(LTRIM(RTRIM(COALESCE(NULLIF(nv.EzequoteEmail, ''), nv.Email))), '') AS EmpEmail
        FROM [Ezequotepersonalmanagement].[dbo].[NhanVien] nv
        WHERE nv.MaNV = @P1
        "#,
    );
    q.bind(ma_nv);
    let rows = q.query(&mut hrm_conn).await?.into_first_result().await?;
    let mut ten_eng: Option<String> = None;
    let mut ma_bo_phan: Option<String> = None;
    let mut emp_email: Option<String> = None;

    if let Some(row) = rows.first() {
        if let Some(bytes) = row.get::<&[u8], _>("Image") {
            if !bytes.is_empty() {
                return Ok(Some(EmployeeAvatar::Bytes(bytes.to_vec())));
            }
        }
        if let Some(hinh) = row.get::<&str, _>("HinhAnhText").map(str::trim) {
            if hinh.starts_with("http://") || hinh.starts_with("https://") {
                return Ok(Some(EmployeeAvatar::RedirectUrl(hinh.to_string())));
            }
        }
        ten_eng = row.get::<&str, _>("TenEng").map(ToString::to_string);
        ma_bo_phan = row.get::<&str, _>("MaBoPhan").map(ToString::to_string);
        emp_email = row.get::<&str, _>("EmpEmail").map(ToString::to_string);
    }

    if ten_eng.is_some() || emp_email.is_some() {
        let mut oq = Query::new(
            r#"
            SELECT TOP 1 LTRIM(RTRIM(image)) AS ImageUrl
            FROM [emsflow].[dbo].[org_chart_nodes]
            WHERE image IS NOT NULL
              AND LTRIM(RTRIM(image)) LIKE 'http%'
              AND (
                  (@P1 IS NOT NULL AND LOWER(LTRIM(RTRIM(email))) = LOWER(@P1))
                  OR (@P2 IS NOT NULL AND LOWER(LTRIM(RTRIM(name))) = LOWER(@P2))
              )
            ORDER BY
                CASE WHEN @P1 IS NOT NULL AND LOWER(LTRIM(RTRIM(email))) = LOWER(@P1) THEN 0 ELSE 1 END,
                CASE WHEN @P3 IS NOT NULL AND LOWER(LTRIM(RTRIM(ISNULL(team, '')))) = LOWER(@P3) THEN 0 ELSE 1 END,
                updated_at DESC
            "#,
        );
        oq.bind(emp_email.as_deref());
        oq.bind(ten_eng.as_deref());
        oq.bind(ma_bo_phan.as_deref());
        if let Ok(orows) = oq.query(&mut hrm_conn).await {
            if let Ok(list) = orows.into_first_result().await {
                if let Some(url) = list.first().and_then(|r| r.get::<&str, _>("ImageUrl")) {
                    return Ok(Some(EmployeeAvatar::RedirectUrl(url.to_string())));
                }
            }
        }
    }

    let mut cc_conn = chamcong_pool.get().await?;
    let mut cq = Query::new(
        r#"
        SELECT TOP 1 AvatarUrl
        FROM dbo.tblCameraPerson
        WHERE (MaNV = @P1 OR AliasID = @P1)
          AND AvatarUrl IS NOT NULL
          AND LTRIM(RTRIM(AvatarUrl)) <> ''
        ORDER BY UpdatedAt DESC
        "#,
    );
    cq.bind(ma_nv);
    let crows = cq.query(&mut cc_conn).await?.into_first_result().await?;
    if let Some(crow) = crows.first() {
        if let Some(url) = crow.get::<&str, _>("AvatarUrl").map(str::trim) {
            if url.starts_with("http://") || url.starts_with("https://") {
                return Ok(Some(EmployeeAvatar::RedirectUrl(url.to_string())));
            }
        }
    }

    Ok(None)
}

/// Lists holidays for a given year from `ChamCongDB.dbo.tblHolidays`.
pub async fn fetch_holidays(
    chamcong_pool: &MssqlPool,
    _hrm_pool: &MssqlPool,
    year: i32,
) -> Result<Vec<HrmHolidayRecord>> {
    let mut map: std::collections::BTreeMap<NaiveDate, HrmHolidayRecord> =
        std::collections::BTreeMap::new();

    if let Ok(mut cc_conn) = chamcong_pool.get().await {
        let mut cq = Query::new(
            r#"
            IF OBJECT_ID('dbo.tblHolidays', 'U') IS NOT NULL
            BEGIN
                SELECT Id, HolidayDate, Name, IsPaid, Note
                FROM dbo.tblHolidays
                WHERE YEAR(HolidayDate) = @P1
                ORDER BY HolidayDate ASC
            END
            "#,
        );
        cq.bind(year);
        if let Ok(stream) = cq.query(&mut cc_conn).await {
            if let Ok(crows) = stream.into_first_result().await {
                for r in crows {
                    if let Some(d) = r.get::<NaiveDate, _>("HolidayDate") {
                        map.insert(
                            d,
                            HrmHolidayRecord {
                                id: r.get::<i32, _>("Id").unwrap_or(0),
                                holiday_date: d,
                                name: r.get::<&str, _>("Name").unwrap_or_default().trim().to_string(),
                                is_paid: r.get::<bool, _>("IsPaid").unwrap_or(true),
                                note: r.get::<&str, _>("Note").map(|s| s.trim().to_string()),
                                source: "chamcong".to_string(),
                            },
                        );
                    }
                }
            }
        }
    }

    Ok(map.into_values().collect())
}

/// Inserts or updates a holiday in `ChamCongDB.dbo.tblHolidays`.
pub async fn upsert_holiday(
    chamcong_pool: &MssqlPool,
    holiday_date: NaiveDate,
    name: &str,
    is_paid: bool,
    note: Option<&str>,
    created_by: Option<&str>,
) -> Result<()> {
    let mut conn = chamcong_pool.get().await?;
    let sql = r#"
        MERGE dbo.tblHolidays AS target
        USING (SELECT @P1 AS HolidayDate) AS source
        ON target.HolidayDate = source.HolidayDate
        WHEN MATCHED THEN
            UPDATE SET Name = @P2, IsPaid = @P3, Note = @P4, CreatedBy = @P5
        WHEN NOT MATCHED THEN
            INSERT (HolidayDate, Name, IsPaid, Note, CreatedBy, CreatedAt)
            VALUES (@P1, @P2, @P3, @P4, @P5, SYSUTCDATETIME());
    "#;
    let mut q = Query::new(sql);
    q.bind(holiday_date);
    q.bind(name.trim());
    q.bind(is_paid);
    q.bind(note.map(str::trim).filter(|s| !s.is_empty()));
    q.bind(created_by);
    q.execute(&mut conn).await?;
    Ok(())
}

/// Deletes a holiday by Id from `ChamCongDB.dbo.tblHolidays`.
pub async fn delete_holiday(chamcong_pool: &MssqlPool, id: i32) -> Result<u64> {
    let mut conn = chamcong_pool.get().await?;
    let mut q = Query::new("DELETE FROM dbo.tblHolidays WHERE Id = @P1");
    q.bind(id);
    let res = q.execute(&mut conn).await?;
    Ok(res.total())
}

/// Reads user self-edited profile overrides from `ChamCongDB.dbo.tblProfileOverride`.
pub async fn fetch_profile_override(
    chamcong_pool: &MssqlPool,
    ma_nv: &str,
) -> Result<Option<UpdateMyProfileRequest>> {
    let mut conn = chamcong_pool.get().await?;
    let mut q = Query::new(
        r#"
        IF OBJECT_ID('dbo.tblProfileOverride', 'U') IS NOT NULL
        BEGIN
            SELECT TOP 1
                TenEng, BirthDate, Gender, Hometown, IdCard,
                Email, Phone, BankAccount, TaxCode, SocialInsuranceCode
            FROM dbo.tblProfileOverride
            WHERE MaNV = @P1
        END
        "#,
    );
    q.bind(ma_nv);
    let rows = q.query(&mut conn).await?.into_first_result().await?;
    let Some(r) = rows.first() else {
        return Ok(None);
    };
    Ok(Some(UpdateMyProfileRequest {
        ten_eng: r.get::<&str, _>("TenEng").map(ToString::to_string),
        birth_date: r.get::<NaiveDate, _>("BirthDate").map(|d| d.to_string()),
        gender: r.get::<bool, _>("Gender"),
        hometown: r.get::<&str, _>("Hometown").map(ToString::to_string),
        id_card: r.get::<&str, _>("IdCard").map(ToString::to_string),
        email: r.get::<&str, _>("Email").map(ToString::to_string),
        phone: r.get::<&str, _>("Phone").map(ToString::to_string),
        bank_account: r.get::<&str, _>("BankAccount").map(ToString::to_string),
        tax_code: r.get::<&str, _>("TaxCode").map(ToString::to_string),
        social_insurance_code: r
            .get::<&str, _>("SocialInsuranceCode")
            .map(ToString::to_string),
    }))
}

/// Saves user self-edited profile fields into `ChamCongDB.dbo.tblProfileOverride`
/// without ever modifying `Ezequotepersonalmanagement.dbo.NhanVien`.
pub async fn upsert_profile_override(
    chamcong_pool: &MssqlPool,
    ma_nv: &str,
    req: &UpdateMyProfileRequest,
) -> Result<()> {
    let clean = |v: &Option<String>| -> Option<String> {
        v.as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
    };
    let parsed_dob: Option<NaiveDate> = req
        .birth_date
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .and_then(|s| NaiveDate::parse_from_str(s, "%Y-%m-%d").ok());

    let mut conn = chamcong_pool.get().await?;
    let sql = r#"
        MERGE dbo.tblProfileOverride AS target
        USING (SELECT @P1 AS MaNV) AS source
        ON target.MaNV = source.MaNV
        WHEN MATCHED THEN
            UPDATE SET
                TenEng = @P2,
                BirthDate = @P3,
                Gender = @P4,
                Hometown = @P5,
                IdCard = @P6,
                Email = @P7,
                Phone = @P8,
                BankAccount = @P9,
                TaxCode = @P10,
                SocialInsuranceCode = @P11,
                UpdatedAt = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN
            INSERT (MaNV, TenEng, BirthDate, Gender, Hometown, IdCard, Email, Phone, BankAccount, TaxCode, SocialInsuranceCode, UpdatedAt)
            VALUES (@P1, @P2, @P3, @P4, @P5, @P6, @P7, @P8, @P9, @P10, @P11, SYSUTCDATETIME());
    "#;
    let mut q = Query::new(sql);
    q.bind(ma_nv);
    q.bind(clean(&req.ten_eng));
    q.bind(parsed_dob);
    q.bind(req.gender);
    q.bind(clean(&req.hometown));
    q.bind(clean(&req.id_card));
    q.bind(clean(&req.email));
    q.bind(clean(&req.phone));
    q.bind(clean(&req.bank_account));
    q.bind(clean(&req.tax_code));
    q.bind(clean(&req.social_insurance_code));
    q.execute(&mut conn).await?;
    Ok(())
}
