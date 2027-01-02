use axum::extract::State;
use axum::http::{ Method, StatusCode };
use axum::routing::get;
use axum::{ Json, Router };
use serde::Deserialize;
use serde_json::{ json, Value };

use crate::auth::{ AdminUser, AuthUser };
use crate::error::{ ApiError, ApiResult, JsonBody, PathParam, QueryParam };
use crate::route::candle::{ self, CandleQuery };
use crate::service;
use crate::state::AppState;
use crate::util::sanitize::{ sanitize_coingecko_id, sanitize_query };


#[derive(Deserialize)]
struct SearchQuery
{
	q: String,
	limit: Option<u32>,
}

#[derive(Deserialize)]
struct ExternalSearchBody
{
	query: String,
}

#[derive(Deserialize)]
struct CreateBody
{
	id: String,
}


/**
* service-cryptocurrency holds the cryptocurrency logic. These routes check the user's login and the input, then call
* it.
*/
pub fn router() -> Router<AppState>
{
	Router::new().route("/", axum::routing::post(create)).route("/search", get(search).post(search_external)).route(
		"/:id",
		get(read).delete(remove)
	).route(
		"/:id/candles",
		get(candles)
	)
}


fn parse_id(id: &str) -> ApiResult<String>
{
	sanitize_coingecko_id(id).ok_or_else(|| ApiError::bad_request("Invalid cryptocurrency id"))
}

fn parse_query(query: &str) -> ApiResult<String>
{
	let query: String = sanitize_query(query, 20).to_lowercase();

	if query.is_empty()
	{
		return Err(ApiError::bad_request("A search query is required"));
	}

	Ok(query)
}


/// GET /api/cryptocurrency/search?q=eth  (database only)
async fn search(State(state): State<AppState>, QueryParam(query): QueryParam<SearchQuery>) -> ApiResult<Json<Value>>
{
	let q: String = parse_query(&query.q)?;
	let limit: u32 = query.limit.unwrap_or(25).clamp(1, 100);

	let (_, cryptocurrencies) = service::call(
		&state,
		service::cryptocurrency(&state.config),
		Method::GET,
		"/cryptocurrency/search",
		&[("q", q), ("limit", limit.to_string())],
		None,
	).await?;

	Ok(Json(cryptocurrencies))
}

/// POST /api/cryptocurrency/search  { "query": "eth" }  (pulls CoinGecko results in first, at most weekly per query)
async fn search_external(
	State(state): State<AppState>,
	_user: AuthUser,
	JsonBody(body): JsonBody<ExternalSearchBody>,
) -> ApiResult<Json<Value>>
{
	let q: String = parse_query(&body.query)?;

	let (_, result) = service::call(
		&state,
		service::cryptocurrency(&state.config),
		Method::POST,
		"/cryptocurrency/search",
		&[],
		Some(json!({ "query": q })),
	).await?;

	Ok(Json(result))
}

/// GET /api/cryptocurrency/:id
async fn read(State(state): State<AppState>, PathParam(id): PathParam<String>) -> ApiResult<Json<Value>>
{
	let (_, cryptocurrency) = service::call(
		&state,
		service::cryptocurrency(&state.config),
		Method::GET,
		&format!("/cryptocurrency/{}", parse_id(&id)?),
		&[],
		None,
	).await?;

	Ok(Json(cryptocurrency))
}

/// POST /api/cryptocurrency  { "id": "ethereum" }
async fn create(
	State(state): State<AppState>,
	_user: AuthUser,
	JsonBody(body): JsonBody<CreateBody>,
) -> ApiResult<(StatusCode, Json<Value>)>
{
	let (_, created) = service::call(
		&state,
		service::cryptocurrency(&state.config),
		Method::POST,
		"/cryptocurrency",
		&[],
		Some(json!({ "coingecko_id": parse_id(&body.id)? })),
	).await?;

	Ok((StatusCode::CREATED, Json(created)))
}

/// DELETE /api/cryptocurrency/:id  (admin; cascades to positions holding it)
async fn remove(
	State(state): State<AppState>,
	_admin: AdminUser,
	PathParam(id): PathParam<String>,
) -> ApiResult<StatusCode>
{
	service::call(
		&state,
		service::cryptocurrency(&state.config),
		Method::DELETE,
		&format!("/cryptocurrency/{}", parse_id(&id)?),
		&[],
		None,
	).await?;

	Ok(StatusCode::NO_CONTENT)
}

/// GET /api/cryptocurrency/:id/candles?timeframe=5&limit=600
async fn candles(
	State(state): State<AppState>,
	_user: AuthUser,
	PathParam(id): PathParam<String>,
	QueryParam(query): QueryParam<CandleQuery>,
) -> ApiResult<Json<Value>>
{
	let asset_path: String = format!("/asset/cryptocurrency/{}", parse_id(&id)?);

	candle::read(&state, &asset_path, "Cryptocurrency not found", query).await
}
