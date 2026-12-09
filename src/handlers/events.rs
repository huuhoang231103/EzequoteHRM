use std::convert::Infallible;
use std::time::Duration;

use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse,
    },
};
use futures_util::stream::{self, Stream};
use serde::Deserialize;
use tokio::sync::broadcast::error::RecvError;
use tracing::{info, warn};

use crate::auth::verify_jwt;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct EventsQuery {
    pub token: Option<String>,
}

/// Server-Sent Events stream for realtime attendance updates.
/// Browser `EventSource` passes JWT via `?token=<jwt>`.
pub async fn stream_events(
    State(state): State<AppState>,
    Query(query): Query<EventsQuery>,
) -> impl IntoResponse {
    let Some(token) = query.token.as_deref().map(str::trim).filter(|s| !s.is_empty()) else {
        return StatusCode::UNAUTHORIZED.into_response();
    };

    if verify_jwt(token, &state.config.jwt_secret).is_err() {
        warn!("SSE connection rejected: invalid JWT");
        return StatusCode::UNAUTHORIZED.into_response();
    }

    let rx = state.events_tx.subscribe();
    info!(subscribers = state.events_tx.receiver_count(), "SSE client connected");
    let stream = make_sse_stream(rx);

    Sse::new(stream)
        .keep_alive(KeepAlive::new().interval(Duration::from_secs(15)).text("keep-alive"))
        .into_response()
}

fn make_sse_stream(
    rx: tokio::sync::broadcast::Receiver<crate::state::RealtimeEvent>,
) -> impl Stream<Item = Result<Event, Infallible>> {
    stream::unfold((rx, true), |(mut rx, first)| async move {
        if first {
            let init_ev = Event::default().event("connected").data("ok");
            return Some((Ok(init_ev), (rx, false)));
        }
        loop {
            match rx.recv().await {
                Ok(ev) => {
                    let payload = serde_json::to_string(&ev).unwrap_or_default();
                    let event = Event::default().event(ev.kind).data(payload);
                    return Some((Ok(event), (rx, false)));
                }
                Err(RecvError::Lagged(_)) => continue,
                Err(RecvError::Closed) => return None,
            }
        }
    })
}
