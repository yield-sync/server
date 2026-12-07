use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::get;
use axum::{ Json, Router };
use serde::Deserialize;
use serde_json::{ json, Value };

use crate::auth::{ AdminUser, AuthUser };
use crate::database::{ table_asset, table_cryptocurrency };
use crate::database::table_cryptocurrency::Cryptocurrency;
use crate::error::{ ApiError, ApiResult, JsonBody, PathParam, QueryParam };
use crate::handler::handler_cryptocurrency;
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


pub fn router() -> Router<AppState>
{
	Router::new().route(
		"/",
		axum::routing::post(create)
	).route(
		"/search",
		get(search).post(search_external)
	).route(
		"/:id",
		get(read).delete(remove)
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
async fn search(
	State(state): State<AppState>,
	QueryParam(query): QueryParam<SearchQuery>,
) -> ApiResult<Json<Vec<Cryptocurrency>>>
{
	let q: String = parse_query(&query.q)?;

	Ok(Json(table_cryptocurrency::search(&state.db, &q, query.limit.unwrap_or(25).clamp(1, 100)).await?))
}

/// POST /api/cryptocurrency/search  { "query": "eth" }  (pulls CoinGecko results in first, at most weekly per query)
async fn search_external(
	State(state): State<AppState>,
	_user: AuthUser,
	JsonBody(body): JsonBody<ExternalSearchBody>,
) -> ApiResult<Json<Value>>
{
	let q: String = parse_query(&body.query)?;

	let external_request_made: bool = handler_cryptocurrency::refresh_query(&state, &q).await?;

	let cryptocurrencies: Vec<Cryptocurrency> = table_cryptocurrency::search(&state.db, &q, 25).await?;

	Ok(Json(json!({ "external_request_made": external_request_made, "cryptocurrencies": cryptocurrencies })))
}

/// GET /api/cryptocurrency/:id
async fn read(State(state): State<AppState>, PathParam(id): PathParam<String>) -> ApiResult<Json<Cryptocurrency>>
{
	table_cryptocurrency::select_by_id(&state.db, &parse_id(&id)?).await?.map(Json).ok_or_else(
		|| ApiError::not_found("Cryptocurrency not found")
	)
}

/// POST /api/cryptocurrency  { "id": "ethereum" }
async fn create(
	State(state): State<AppState>,
	_user: AuthUser,
	JsonBody(body): JsonBody<CreateBody>,
) -> ApiResult<(StatusCode, Json<Cryptocurrency>)>
{
	let id: String = parse_id(&body.id)?;

	handler_cryptocurrency::create(&state, &id).await?;

	let created: Cryptocurrency = table_cryptocurrency::select_by_id(&state.db, &id).await?.ok_or_else(
		|| ApiError::Internal(format!("Created cryptocurrency {} could not be read back", id))
	)?;

	Ok((StatusCode::CREATED, Json(created)))
}

/// DELETE /api/cryptocurrency/:id  (admin; cascades to positions holding it)
async fn remove(
	State(state): State<AppState>,
	_admin: AdminUser,
	PathParam(id): PathParam<String>,
) -> ApiResult<StatusCode>
{
	let asset_id: i32 = table_asset::asset_id_by_coingecko_id(&state.db, &parse_id(&id)?).await?.ok_or_else(
		|| ApiError::not_found("Cryptocurrency not found")
	)?;

	table_asset::delete(&state.db, asset_id).await?;

	Ok(StatusCode::NO_CONTENT)
}
