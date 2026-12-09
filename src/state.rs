use std::sync::Arc;

use serde::Serialize;
use tokio::sync::broadcast;

use crate::config::AppConfig;
use crate::db::MssqlPool;

#[derive(Debug, Clone, Serialize)]
pub struct RealtimeEvent {
    pub kind: String,
    pub work_date: String,
    pub ma_nv: Option<String>,
}

#[derive(Clone)]
pub struct AppState {
    pub chamcong_pool: MssqlPool,
    pub hrm_pool: MssqlPool,
    pub config: Arc<AppConfig>,
    pub events_tx: broadcast::Sender<RealtimeEvent>,
}
