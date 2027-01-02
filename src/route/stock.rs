use axum::extract::State;
use axum::http::Method;
use axum::routing::get;
use axum::{ Json, Router };
use serde::Deserialize;
use serde_json::Value;

use crate::auth::AuthUser;
use crate::error::{ ApiError, ApiResult, PathParam, QueryParam };
use crate::route::candle::{ self, CandleQuery };
use crate::service;
use crate::state::AppState;
use crate::util::cik::normalize_cik;
use crate::util::sanitize::normalize_ticker;



#[derive(Deserialize)]
struct SearchQuery
{
	q: String,
	limit: Option<u32>,
}

/**
* service-security answers stock lookups and search, and service-asset and service-candle answer candles. These routes
* check the user's login and the input, then call them.
*/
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

/// GET /api/stock/search?q=AAP&limit=25
async fn search(
	State(state): State<AppState>,
	_user: AuthUser,
	QueryParam(query): QueryParam<SearchQuery>,
) -> ApiResult<Json<Value>>
{
	let prefix: String = normalize_ticker(&query.q);

	if prefix.is_empty()
	{
		return Err(ApiError::bad_request("q must contain a ticker prefix"));
	}

	let limit: u32 = query.limit.unwrap_or(25).clamp(1, 100);

	let (_, stocks) = service::call(
		&state,
		service::security(&state.config),
		Method::GET,
		"/security/search",
		&[("q", prefix), ("limit", limit.to_string())],
		None,
	).await?;

	Ok(Json(stocks))
}

/// GET /api/stock/:cik  ({ stock, earnings } from service-security as it is)
async fn read_by_cik(
	State(state): State<AppState>,
	_user: AuthUser,
	PathParam(cik): PathParam<String>,
) -> ApiResult<Json<Value>>
{
	let (_, stock) = service::call(
		&state,
		service::security(&state.config),
		Method::GET,
		&format!("/security/{}", parse_cik(&cik)?),
		&[],
		None,
	).await?;

	Ok(Json(stock))
}

/// GET /api/stock/symbol/:symbol
async fn read_by_symbol(
	State(state): State<AppState>,
	_user: AuthUser,
	PathParam(symbol): PathParam<String>,
) -> ApiResult<Json<Value>>
{
	let ticker: String = normalize_ticker(&symbol);

	if ticker.is_empty()
	{
		return Err(ApiError::not_found("Stock not found"));
	}

	let (_, stock) = service::call(
		&state,
		service::security(&state.config),
		Method::GET,
		&format!("/security/ticker/{}", ticker),
		&[],
		None,
	).await?;

	Ok(Json(stock))
}

/**
* GET /api/stock/:cik/candles?timeframe=5&limit=600
*/
async fn candles(
	State(state): State<AppState>,
	_user: AuthUser,
	PathParam(cik): PathParam<String>,
	QueryParam(query): QueryParam<CandleQuery>,
) -> ApiResult<Json<Value>>
{
	let asset_path: String = format!("/asset/security/{}", parse_cik(&cik)?);

	candle::read(&state, &asset_path, "Stock not found", query).await
}
