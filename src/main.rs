use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::{
    routing::{get, post},
    Router,
};
use chrono::{Duration as ChronoDuration, FixedOffset, Utc};
use tower_http::{cors::CorsLayer, trace::TraceLayer};
use tracing::{error, info};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

use hrm_chamcong_backend::{
    config::AppConfig,
    db,
    handlers::{attendance_suite, auth, chamcong, events, hrm, hrm_extras, hrm_suite, webhook},
    services::sync::sync_attendance_range,
    state::{AppState, RealtimeEvent},
};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();

    tracing_subscriber::registry()
        .with(EnvFilter::try_from_default_env().unwrap_or_else(|_| {
            "info,hrm_chamcong_backend=debug,tower_http=info".into()
        }))
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = Arc::new(AppConfig::from_env()?);

    info!(
        chamcong_host = %config.chamcong_db.host,
        chamcong_port = config.chamcong_db.port,
        chamcong_db = %config.chamcong_db.database,
        hrm_host = %config.hrm_db.host,
        hrm_db = %config.hrm_db.database,
        "Initializing SQL Server connection pools"
    );

    let chamcong_pool = db::create_pool(&config.chamcong_db, 16).await?;
    let hrm_pool = db::create_pool(&config.hrm_db, 8).await?;
    let (events_tx, _) = tokio::sync::broadcast::channel::<RealtimeEvent>(128);

    let state = AppState {
        chamcong_pool,
        hrm_pool,
        config: Arc::clone(&config),
        events_tx,
    };

    if config.sync_interval_seconds > 0 {
        spawn_sync_worker(state.clone());
    }

    let app = Router::new()
        .route("/api/health", get(chamcong::health_check))
        .route("/api/events", get(events::stream_events))
        .route("/api/auth/login", post(auth::login))
        .route("/api/auth/me", get(auth::me))
        .route("/api/accounts/me", get(auth::get_my_account_profile))
        .route(
            "/api/accounts/me/profile",
            axum::routing::patch(auth::update_my_profile_handler),
        )
        .route(
            "/api/accounts/me/password",
            post(auth::change_my_password_handler),
        )
        .route("/api/accounts", get(auth::list_accounts))
        .route(
            "/api/accounts/{ma_nv}",
            axum::routing::patch(auth::update_account_status_handler),
        )
        .route("/api/webhooks/hanet", post(webhook::handle_hanet_webhook))
        .route("/api/chamcong/sync", post(chamcong::trigger_sync))
        .route("/api/chamcong", get(chamcong::get_cham_cong))
        .route("/api/forms", get(chamcong::get_forms))
        .route("/api/hrm/employees", get(hrm::list_hrm_employees))
        .route("/api/hrm/employees/{ma_nv}", get(hrm::get_hrm_employee_detail))
        .route("/api/hrm/monthly", get(hrm::get_hrm_monthly))
        .route("/api/hrm/overtime", get(hrm::get_hrm_overtime))
        .route("/api/hrm/timesheet", get(hrm::get_hrm_timesheet))
        .route("/api/hrm/avatar/{ma_nv}", get(hrm::get_employee_avatar))
        .route(
            "/api/hrm/holidays",
            get(hrm::list_holidays).post(hrm::upsert_holiday_handler),
        )
        .route(
            "/api/hrm/holidays/{id}",
            axum::routing::delete(hrm::delete_holiday_handler),
        )
                .route("/api/hrm/overview", get(hrm_suite::get_overview))
        .route("/api/hrm/notifications", get(hrm_extras::get_notifications))
        .route("/api/hrm/leave-balances", get(hrm_extras::list_leave_balances).post(hrm_extras::upsert_leave_balance))
        .route("/api/hrm/attachments", get(hrm_extras::list_attachments).post(hrm_extras::upload_attachment))
        .route("/api/hrm/attachments/{id}/download", get(hrm_extras::download_attachment))
        .route("/api/hrm/attachments/{id}", axum::routing::delete(hrm_extras::delete_attachment))
        .route("/api/hrm/audit-logs", get(hrm_extras::list_audit_logs).post(hrm_extras::create_audit_log))
        .route("/api/hrm/shifts", get(attendance_suite::list_shifts).post(attendance_suite::create_shift))
        .route("/api/hrm/shifts/{id}", axum::routing::delete(attendance_suite::delete_shift))
        .route("/api/hrm/shift-assignments", get(attendance_suite::list_shift_assignments).post(attendance_suite::create_shift_assignment))
        .route("/api/hrm/shift-assignments/{id}", axum::routing::delete(attendance_suite::delete_shift_assignment))
        .route("/api/hrm/leave-requests", get(attendance_suite::list_leave_requests).post(attendance_suite::create_leave_request))
        .route("/api/hrm/leave-requests/{id}", axum::routing::patch(attendance_suite::review_leave_request).delete(attendance_suite::delete_leave_request))
        .route("/api/hrm/contracts", get(hrm_suite::list_contracts).post(hrm_suite::create_contract))
        .route("/api/hrm/contracts/{id}", axum::routing::patch(hrm_suite::update_contract).delete(hrm_suite::delete_contract))
        .route("/api/hrm/lifecycle", get(hrm_suite::list_lifecycle).post(hrm_suite::create_lifecycle))
        .route("/api/hrm/lifecycle/{id}", axum::routing::patch(hrm_suite::update_lifecycle).delete(hrm_suite::delete_lifecycle))
        .route("/api/hrm/jobs", get(hrm_suite::list_jobs).post(hrm_suite::create_job))
        .route("/api/hrm/jobs/{id}", axum::routing::patch(hrm_suite::update_job).delete(hrm_suite::delete_job))
        .route("/api/hrm/candidates", get(hrm_suite::list_candidates).post(hrm_suite::create_candidate))
        .route("/api/hrm/candidates/{id}", axum::routing::patch(hrm_suite::update_candidate).delete(hrm_suite::delete_candidate))
        .route("/api/hrm/kpi", get(hrm_suite::list_kpi).post(hrm_suite::create_kpi))
        .route("/api/hrm/kpi/{id}", axum::routing::patch(hrm_suite::update_kpi).delete(hrm_suite::delete_kpi))
        .route("/api/hrm/assets", get(hrm_suite::list_assets).post(hrm_suite::create_asset))
        .route("/api/hrm/assets/{id}", axum::routing::patch(hrm_suite::update_asset).delete(hrm_suite::delete_asset))
        .route("/api/hrm/trainings", get(hrm_suite::list_trainings).post(hrm_suite::create_training))
        .route("/api/hrm/trainings/{id}", axum::routing::patch(hrm_suite::update_training).delete(hrm_suite::delete_training))
        .layer(TraceLayer::new_for_http())
        .layer(CorsLayer::permissive())
        .with_state(state);

    let addr: SocketAddr = format!("{}:{}", config.server_host, config.server_port).parse()?;
    info!(%addr, "Starting HRM ChamCong backend server");

    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;

    info!("Server shut down cleanly");
    Ok(())
}

fn spawn_sync_worker(state: AppState) {
    let interval_secs = state.config.sync_interval_seconds;
    let lookback_days = state.config.sync_lookback_days.max(0);
    info!(interval_secs, lookback_days, "Starting background attendance sync worker");

    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(interval_secs));
        let vn_tz = FixedOffset::east_opt(7 * 3600).unwrap();

        loop {
            ticker.tick().await;
            let today = Utc::now().with_timezone(&vn_tz).date_naive();
            let from_date = today - ChronoDuration::days(lookback_days);

            match sync_attendance_range(
                &state.chamcong_pool,
                &state.hrm_pool,
                &state.config.schedule,
                from_date,
                today,
                None,
            )
            .await
            {
                Ok(res) => {
                    if res.upserted_rows > 0 {
                        let _ = state.events_tx.send(RealtimeEvent {
                            kind: "attendance_updated".to_string(),
                            work_date: today.to_string(),
                            ma_nv: None,
                        });
                    }
                }
                Err(err) => {
                    error!(?err, %from_date, %today, "Scheduled attendance sync failed");
                }
            }
        }
    });
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
    info!("Received Ctrl+C, shutting down...");
}




