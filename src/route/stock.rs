use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::get;
use axum::{ Json, Router };
use serde::{ Deserialize, Serialize };
use serde_json::Value;

use crate::auth::AuthUser;
use crate::database::table_earnings::{ self, Earnings };
use crate::database::table_stock::{ self, Stock, StockSummary };
use crate::error::{ ApiError, ApiResult, PathParam, QueryParam };
use crate::state::AppState;
use crate::util::cik::normalize_cik;
use crate::{ log_error, log_warn };
use crate::util::sanitize::normalize_ticker;


const EARNINGS_LIMIT: u32 = 8;


#[derive(Deserialize)]
struct SearchQuery
{
	q: String,
	limit: Option<u32>,
}

#[derive(Deserialize)]
struct CandleQuery
{
	/// Minutes: 1, 3, 5, 15, 60 or 1440 (default 1)
	timeframe: Option<u16>,
	limit: Option<u32>,
}

#[derive(Serialize)]
struct StockResponse
{
	stock: Stock,
	/// Estimates (third party) merged with actuals (SEC filings); either side may be null
	earnings: Vec<Earnings>,
}

#[derive(Deserialize)]
struct AssetResponse
{
	asset_id: i32,
}


pub fn router() -> Router<AppState>
{
	Router::new().route(
		"/search",
		get(search)
	).route(
		"/symbol/:symbol",
		get(read_by_symbol)
	).route(
		"/:cik",
		get(read_by_cik)
	).route(
		"/:cik/candles",
		get(candles)
	)
}


fn parse_cik(cik: &str) -> ApiResult<String>
{
	normalize_cik(cik).ok_or_else(|| ApiError::bad_request("cik must be numeric"))
}

async fn stock_response(state: &AppState, stock: Stock) -> ApiResult<Json<StockResponse>>
{
	let earnings: Vec<Earnings> = table_earnings::select_by_cik(&state.db, &stock.cik, EARNINGS_LIMIT).await?;

	Ok(Json(StockResponse { stock, earnings }))
}


/// GET /api/stock/search?q=AAP&limit=25
async fn search(
	State(state): State<AppState>,
	_user: AuthUser,
	QueryParam(query): QueryParam<SearchQuery>,
) -> ApiResult<Json<Vec<StockSummary>>>
{
	let prefix: String = normalize_ticker(&query.q);

	if prefix.is_empty()
	{
		return Err(ApiError::bad_request("q must contain a ticker prefix"));
	}

	Ok(Json(table_stock::search(&state.db, &prefix, query.limit.unwrap_or(25).clamp(1, 100)).await?))
}

/// GET /api/stock/:cik
async fn read_by_cik(
	State(state): State<AppState>,
	_user: AuthUser,
	PathParam(cik): PathParam<String>,
) -> ApiResult<Json<StockResponse>>
{
	let stock: Stock = table_stock::select_by_cik(&state.db, &parse_cik(&cik)?).await?.ok_or_else(
		|| ApiError::not_found("Stock not found")
	)?;

	stock_response(&state, stock).await
}

/// GET /api/stock/symbol/:symbol
async fn read_by_symbol(
	State(state): State<AppState>,
	_user: AuthUser,
	PathParam(symbol): PathParam<String>,
) -> ApiResult<Json<StockResponse>>
{
	let not_found = || ApiError::not_found("Stock not found");

	let cik: String = table_stock::cik_by_ticker(&state.db, &normalize_ticker(&symbol)).await?.ok_or_else(not_found)?;

	let stock: Stock = table_stock::select_by_cik(&state.db, &parse_cik(&cik)?).await?.ok_or_else(not_found)?;

	stock_response(&state, stock).await
}

/**
* GET /api/stock/:cik/candles?timeframe=5&limit=600
*
* Asks service-asset for the stock's asset id, then service-candle for its candles, and returns service-candle's
* answer as it is: `{ asset_id, timeframe, candles }`. service-candle checks timeframe and caps limit.
*/
async fn candles(
	State(state): State<AppState>,
	_user: AuthUser,
	PathParam(cik): PathParam<String>,
	QueryParam(query): QueryParam<CandleQuery>,
) -> ApiResult<Json<Value>>
{
	let cik: String = parse_cik(&cik)?;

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

	let asset_response = state.http.get(format!("{}/asset/security/{}", asset_url, cik)).bearer_auth(
		asset_key
	).send().await.map_err(
		|error| unavailable("service-asset", error.to_string())
	)?;

	let asset_id: i32 = match asset_response.status()
	{
		StatusCode::OK => asset_response.json::<AssetResponse>().await.map_err(
			|error| unavailable("service-asset", error.to_string())
		)?.asset_id,
		StatusCode::NOT_FOUND => return Err(ApiError::not_found("Stock not found")),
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
