use anyhow::{Context, Result};
use chrono::NaiveTime;
use std::env;

#[derive(Debug, Clone)]
pub struct DbConfig {
    pub host: String,
    pub port: u16,
    pub database: String,
    pub user: String,
    pub password: String,
    pub trust_cert: bool,
}

impl DbConfig {
    /// Parses `host` or `host,port` (SQL Server convention like `14.241.197.188,8386`).
    pub fn from_env(prefix: &str, default_db: &str) -> Result<Self> {
        let raw_host = env::var(format!("{prefix}_HOST"))
            .with_context(|| format!("Missing env {prefix}_HOST"))?;

        let (host, port) = if let Some((h, p)) = raw_host.split_once(',') {
            let parsed_port: u16 = p
                .trim()
                .parse()
                .with_context(|| format!("Invalid port in {prefix}_HOST: {raw_host}"))?;
            (h.trim().to_string(), parsed_port)
        } else {
            (raw_host.trim().to_string(), 1433)
        };

        let database = env::var(format!("{prefix}_NAME")).unwrap_or_else(|_| default_db.to_string());
        let user = env::var(format!("{prefix}_USER"))
            .with_context(|| format!("Missing env {prefix}_USER"))?;
        let password = env::var(format!("{prefix}_PASSWORD"))
            .with_context(|| format!("Missing env {prefix}_PASSWORD"))?;
        let trust_cert = env::var(format!("{prefix}_TRUST_CERT"))
            .map(|v| v.eq_ignore_ascii_case("true") || v == "1")
            .unwrap_or(true);

        Ok(Self {
            host,
            port,
            database,
            user,
            password,
            trust_cert,
        })
    }
}

#[derive(Debug, Clone)]
pub struct ScheduleConfig {
    pub work_start: NaiveTime,
    pub work_end: NaiveTime,
    pub lunch_start: NaiveTime,
    pub lunch_end: NaiveTime,
    pub standard_work_hours: f64,
    pub late_grace_minutes: i64,
}

impl Default for ScheduleConfig {
    fn default() -> Self {
        Self {
            work_start: NaiveTime::from_hms_opt(7, 0, 0).unwrap(),
            work_end: NaiveTime::from_hms_opt(17, 30, 0).unwrap(),
            lunch_start: NaiveTime::from_hms_opt(11, 30, 0).unwrap(),
            lunch_end: NaiveTime::from_hms_opt(13, 0, 0).unwrap(),
            standard_work_hours: 9.0,
            late_grace_minutes: 0,
        }
    }
}

impl ScheduleConfig {
    pub fn from_env() -> Result<Self> {
        let parse_time = |key: &str, default: &str| -> Result<NaiveTime> {
            let val = env::var(key).unwrap_or_else(|_| default.to_string());
            NaiveTime::parse_from_str(val.trim(), "%H:%M")
                .with_context(|| format!("Invalid time format for {key} (expected HH:MM): {val}"))
        };

        let standard_work_hours: f64 = env::var("STANDARD_WORK_HOURS")
            .unwrap_or_else(|_| "9.0".to_string())
            .parse()
            .context("Invalid STANDARD_WORK_HOURS")?;

        let late_grace_minutes: i64 = env::var("LATE_GRACE_MINUTES")
            .unwrap_or_else(|_| "0".to_string())
            .parse()
            .context("Invalid LATE_GRACE_MINUTES")?;

        Ok(Self {
            work_start: parse_time("WORK_START", "07:00")?,
            work_end: parse_time("WORK_END", "17:30")?,
            lunch_start: parse_time("LUNCH_START", "11:30")?,
            lunch_end: parse_time("LUNCH_END", "13:00")?,
            standard_work_hours,
            late_grace_minutes,
        })
    }
}

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub server_host: String,
    pub server_port: u16,
    pub chamcong_db: DbConfig,
    pub hrm_db: DbConfig,
    pub hanet_client_secret: Option<String>,
    pub jwt_secret: String,
    pub jwt_ttl_hours: i64,
    pub admin_default_password: String,
    pub schedule: ScheduleConfig,
    pub sync_interval_seconds: u64,
    pub sync_lookback_days: i64,
}

impl AppConfig {
    pub fn from_env() -> Result<Self> {
        let server_host = env::var("SERVER_HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
        let server_port: u16 = env::var("SERVER_PORT")
            .unwrap_or_else(|_| "8080".to_string())
            .parse()
            .context("Invalid SERVER_PORT")?;

        let chamcong_db = DbConfig::from_env("CHAMCONG_DB", "ChamCongDB")?;
        let hrm_db = DbConfig::from_env("HRM_DB", "Ezequotepersonalmanagement")?;

        let hanet_client_secret = env::var("HANET_CLIENT_SECRET")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let jwt_secret = env::var("JWT_SECRET")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "ezequote-hrm-dev-jwt-secret-change-me".to_string());

        let jwt_ttl_hours: i64 = env::var("JWT_TTL_HOURS")
            .unwrap_or_else(|_| "24".to_string())
            .parse()
            .context("Invalid JWT_TTL_HOURS")?;

        let admin_default_password = env::var("ADMIN_DEFAULT_PASSWORD")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Admin@123".to_string());

        let schedule = ScheduleConfig::from_env()?;

        let sync_interval_seconds: u64 = env::var("SYNC_INTERVAL_SECONDS")
            .unwrap_or_else(|_| "300".to_string())
            .parse()
            .context("Invalid SYNC_INTERVAL_SECONDS")?;

        let sync_lookback_days: i64 = env::var("SYNC_LOOKBACK_DAYS")
            .unwrap_or_else(|_| "1".to_string())
            .parse()
            .context("Invalid SYNC_LOOKBACK_DAYS")?;

        Ok(Self {
            server_host,
            server_port,
            chamcong_db,
            hrm_db,
            hanet_client_secret,
            jwt_secret,
            jwt_ttl_hours,
            admin_default_password,
            schedule,
            sync_interval_seconds,
            sync_lookback_days,
        })
    }
}
