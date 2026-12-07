use axum::extract::State;
use axum::routing::get;
use axum::{ Json, Router };
use serde::{ Deserialize, Serialize };

use crate::auth::AuthUser;
use crate::database::table_asset_candle::{ self, Candle, TIMEFRAMES };
use crate::database::table_earnings::{ self, Earnings };
use crate::database::table_stock::{ self, Stock, StockSummary };
use crate::error::{ ApiError, ApiResult, PathParam, QueryParam };
use crate::state::AppState;
use crate::util::cik::normalize_cik;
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

#[derive(Serialize)]
struct CandleResponse
{
	asset_id: i32,
	timeframe: u16,
	candles: Vec<Candle>,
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

/// GET /api/stock/:cik/candles?timeframe=5&limit=600
async fn candles(
	State(state): State<AppState>,
	_user: AuthUser,
	PathParam(cik): PathParam<String>,
	QueryParam(query): QueryParam<CandleQuery>,
) -> ApiResult<Json<CandleResponse>>
{
	let timeframe: u16 = query.timeframe.unwrap_or(1);

	if !TIMEFRAMES.contains(&timeframe)
	{
		return Err(ApiError::bad_request(format!("timeframe must be one of {:?}", TIMEFRAMES)));
	}

	let security = crate::database::table_asset::security_by_cik(&state.db, &parse_cik(&cik)?).await?.ok_or_else(
		|| ApiError::not_found("Stock not found")
	)?;

	let max: u32 = state.config.maximum_candles_per_interval;
	let limit: u32 = query.limit.unwrap_or(max).clamp(1, max);

	Ok(
		Json(
			CandleResponse
			{
				asset_id: security.asset_id,
				timeframe,
				candles: table_asset_candle::select_recent(&state.db, security.asset_id, timeframe, limit).await?,
			}
		)
	)
}
