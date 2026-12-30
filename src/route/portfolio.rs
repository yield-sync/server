use axum::body::{ Body, Bytes };
use axum::extract::{ OriginalUri, State };
use axum::http::{ header, HeaderMap, HeaderValue, Method, StatusCode };
use axum::response::Response;
use axum::routing::any;
use axum::Router;

use crate::auth::AuthUser;
use crate::error::{ ApiError, ApiResult };
use crate::state::AppState;
use crate::{ log_error, log_warn };


/**
* service-portfolio handles every portfolio and watchlist route. server checks the user's login, then passes the request on unchanged
* with the service key and the user's id, and returns service-portfolio's response as it is.
*/
pub fn router() -> Router<AppState>
{
	Router::new().route("/", any(forward)).route("/*path", any(forward))
}


/// /api/portfolio/... and /api/watchlist/... -> the same path on service-portfolio, without /api
async fn forward(
	State(state): State<AppState>,
	AuthUser(user): AuthUser,
	method: Method,
	OriginalUri(uri): OriginalUri,
	headers: HeaderMap,
	body: Bytes,
) -> ApiResult<Response>
{
	let (service_url, service_key) = match (&state.config.service_portfolio_url, &state.config.service_portfolio_key)
	{
		(Some(service_url), Some(service_key)) => (service_url, service_key),
		_ => return Err(ApiError::ServiceUnavailable("Portfolio service is not configured".to_string())),
	};

	let path_and_query: &str = uri.path_and_query().map(|p| p.as_str()).unwrap_or("/api/portfolio");
	let path_and_query: &str = path_and_query.strip_prefix("/api").unwrap_or(path_and_query);

	let mut request = state.http.request(method, format!("{}{}", service_url, path_and_query)).bearer_auth(
		service_key
	).header(
		"x-user-id",
		user.id.to_string(),
	).body(
		body
	);

	if let Some(content_type) = headers.get(header::CONTENT_TYPE)
	{
		request = request.header(header::CONTENT_TYPE, content_type);
	}

	let response = request.send().await.map_err(
		|error|
		{
			log_warn!("Portfolio service request failed: {}", error);

			ApiError::ServiceUnavailable("Portfolio service is unavailable".to_string())
		}
	)?;

	let status: StatusCode = response.status();

	// The user's login was already checked here, so a 401 means service-portfolio rejected our service key
	if status == StatusCode::UNAUTHORIZED
	{
		log_error!("Portfolio service rejected the service key. Check APP__SERVICE_PORTFOLIO__KEY");

		return Err(ApiError::ServiceUnavailable("Portfolio service is unavailable".to_string()));
	}

	let content_type: Option<HeaderValue> = response.headers().get(header::CONTENT_TYPE).cloned();

	let bytes: Bytes = response.bytes().await.map_err(
		|error|
		{
			log_warn!("Portfolio service response failed: {}", error);

			ApiError::ServiceUnavailable("Portfolio service is unavailable".to_string())
		}
	)?;

	let mut builder = Response::builder().status(status);

	if let Some(content_type) = content_type
	{
		builder = builder.header(header::CONTENT_TYPE, content_type);
	}

	builder.body(Body::from(bytes)).map_err(|error| ApiError::Internal(error.to_string()))
}
