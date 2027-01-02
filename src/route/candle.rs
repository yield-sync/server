use axum::http::StatusCode;
use axum::Json;
use serde::Deserialize;
use serde_json::Value;

use crate::error::{ ApiError, ApiResult };
use crate::state::AppState;
use crate::{ log_error, log_warn };


#[derive(Deserialize)]
pub struct CandleQuery
{
	/// Minutes: 1, 3, 5, 15, 60 or 1440 (default 1)
	pub timeframe: Option<u16>,
	pub limit: Option<u32>,
}

#[derive(Deserialize)]
struct AssetResponse
{
	asset_id: i32,
}


/**
* The candles of a stock or a cryptocurrency. Asks service-asset (at `asset_path`) for the asset id, then
* service-candle for its candles, and returns service-candle's answer as it is: `{ asset_id, timeframe, candles }`.
* service-candle checks timeframe and caps limit.
*/
pub async fn read(
	state: &AppState,
	asset_path: &str,
	not_found: &str,
	query: CandleQuery,
) -> ApiResult<Json<Value>>
{
	let (asset_url, asset_key, candle_url, candle_key) = match (
		&state.config.service_asset_url,
		&state.config.service_asset_key,
		&state.config.service_candle_url,
		&state.config.service_candle_key,
	)
	{
		(Some(asset_url), Some(asset_key), Some(candle_url), Some(candle_key)) =>
		{
			(asset_url, asset_key, candle_url, candle_key)
		}
		_ => return Err(ApiError::ServiceUnavailable("Candle service is not configured".to_string())),
	};

	let unavailable = |service: &str, error: String| -> ApiError
	{
		log_warn!("{} request failed: {}", service, error);

		ApiError::ServiceUnavailable("Candle service is unavailable".to_string())
	};

	let asset_response = state.http.get(format!("{}{}", asset_url, asset_path)).bearer_auth(
		asset_key
	).send().await.map_err(
		|error| unavailable("service-asset", error.to_string())
	)?;

	let asset_id: i32 = match asset_response.status()
	{
		StatusCode::OK => asset_response.json::<AssetResponse>().await.map_err(
			|error| unavailable("service-asset", error.to_string())
		)?.asset_id,
		StatusCode::NOT_FOUND => return Err(ApiError::not_found(not_found)),
		status =>
		{
			log_error!("service-asset answered {} for an asset id (check APP__SERVICE_ASSET__KEY on a 401)", status);

			return Err(ApiError::ServiceUnavailable("Candle service is unavailable".to_string()));
		}
	};

	let mut candle_query: Vec<(&str, String)> = Vec::new();

	if let Some(timeframe) = query.timeframe
	{
		candle_query.push(("timeframe", timeframe.to_string()));
	}

	if let Some(limit) = query.limit
	{
		candle_query.push(("limit", limit.to_string()));
	}

	let candle_response = state.http.get(format!("{}/candles/{}", candle_url, asset_id)).bearer_auth(
		candle_key
	).query(
		&candle_query
	).send().await.map_err(
		|error| unavailable("service-candle", error.to_string())
	)?;

	match candle_response.status()
	{
		StatusCode::OK => Ok(
			Json(
				candle_response.json::<Value>().await.map_err(
					|error| unavailable("service-candle", error.to_string())
				)?
			)
		),
		StatusCode::BAD_REQUEST => Err(
			ApiError::bad_request(
				candle_response.text().await.unwrap_or_else(|_| "Invalid timeframe or limit".to_string())
			)
		),
		status =>
		{
			log_error!("service-candle answered {} (check APP__SERVICE_CANDLE__KEY on a 401)", status);

			Err(ApiError::ServiceUnavailable("Candle service is unavailable".to_string()))
		}
	}
}


#[cfg(test)]
mod tests
{
	use axum::routing::get;
	use axum::Router;
	use serde_json::json;
	use sqlx::mysql::MySqlPoolOptions;
	use tokio::net::TcpListener;

	use super::*;
	use crate::config::Config;


	#[tokio::test]
	async fn candles_are_looked_up_by_asset_path()
	{
		let router: Router = Router::new().route(
			"/asset/cryptocurrency/bitcoin",
			get(|| async { Json(json!({ "asset_id": 7 })) }),
		).route(
			"/candles/7",
			get(|| async { Json(json!({ "asset_id": 7, "candles": [] })) }),
		);

		let listener: TcpListener = TcpListener::bind("127.0.0.1:0").await.unwrap();
		let url: String = format!("http://{}", listener.local_addr().unwrap());

		tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });

		std::env::set_var("APP__SECRET_KEY", "test-secret-key-that-is-long-enough-000");
		std::env::set_var("APP__DATABASE__URL", "mysql://nobody@127.0.0.1:1/none");

		let mut config: Config = Config::from_env().unwrap();

		config.service_asset_url = Some(url.clone());
		config.service_asset_key = Some("asset-key".to_string());
		config.service_candle_url = Some(url);
		config.service_candle_key = Some("candle-key".to_string());

		let db = MySqlPoolOptions::new().connect_lazy("mysql://nobody@127.0.0.1:1/none").unwrap();
		let state: AppState = AppState::new(db, config).unwrap();
		let query = || CandleQuery { timeframe: Some(1), limit: None };

		let found = read(&state, "/asset/cryptocurrency/bitcoin", "Cryptocurrency not found", query()).await;

		assert_eq!(found.unwrap().0["asset_id"], 7);

		let missing = read(&state, "/asset/cryptocurrency/nope", "Cryptocurrency not found", query()).await;

		assert!(matches!(missing, Err(ApiError::NotFound(message)) if message == "Cryptocurrency not found"));
	}
}
