pub mod candle;
pub mod cryptocurrency;
pub mod portfolio;
pub mod stock;
pub mod user;

use std::path::Path;

use axum::extract::State;
use axum::http::{ Method, Uri };
use axum::middleware::from_fn_with_state;
use axum::response::IntoResponse;
use axum::routing::get;
use axum::{ Json, Router };
use chrono::Utc;
use serde_json::{ json, Value };
use tower_http::cors::CorsLayer;
use tower_http::services::{ ServeDir, ServeFile };

use crate::error::{ ApiError, ApiResult };
use crate::rate_limit;
use crate::service;
use crate::state::AppState;
use crate::log_info;


/// GET /api
async fn status(State(state): State<AppState>) -> Json<Value>
{
	Json(
		json!({
			"name": "yield_sync_server",
			"version": env!("CARGO_PKG_VERSION"),
			"timestamp": Utc::now(),
			"user_creation_enabled": state.config.enable_user_creation,
		})
	)
}

/// GET /api/sector  (from service-asset)
async fn sectors(State(state): State<AppState>) -> ApiResult<Json<Value>>
{
	let (_, sectors) = service::call(&state, service::asset(&state.config), Method::GET, "/sector", &[], None).await?;

	Ok(Json(sectors))
}

/// GET /api/industry  (from service-asset)
async fn industries(State(state): State<AppState>) -> ApiResult<Json<Value>>
{
	let (_, industries) = service::call(&state, service::asset(&state.config), Method::GET, "/industry", &[], None).await?;

	Ok(Json(industries))
}

async fn api_not_found(uri: Uri) -> impl IntoResponse
{
	ApiError::not_found(format!("Route not found: {}", uri.path()))
}


pub fn router(state: AppState) -> Router
{
	let api: Router<AppState> = Router::new().route(
		"/",
		get(status)
	).route(
		"/sector",
		get(sectors)
	).route(
		"/industry",
		get(industries)
	).nest(
		"/user",
		user::router(state.clone())
	).nest(
		"/portfolio",
		portfolio::router()
	).nest(
		"/watchlist",
		portfolio::router()
	).nest(
		"/stock",
		stock::router()
	).nest(
		"/cryptocurrency",
		cryptocurrency::router()
	).fallback(
		api_not_found
	);

	let mut app: Router<AppState> = Router::new().nest("/api", api);

	// Serve the frontend build (SPA: unknown paths fall back to index.html) when it is present
	let frontend: &Path = Path::new(&state.config.frontend_dir);
	let index = frontend.join("index.html");

	if index.is_file()
	{
		log_info!("Serving frontend from {}", frontend.display());

		app = app.fallback_service(ServeDir::new(frontend).fallback(ServeFile::new(index)));
	}
	else
	{
		app = app.fallback(api_not_found);
	}

	app.layer(from_fn_with_state(state.clone(), rate_limit::global)).layer(CorsLayer::permissive()).with_state(state)
}
