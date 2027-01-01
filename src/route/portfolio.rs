use axum::body::{ Body, Bytes };
use axum::extract::{ OriginalUri, State };
use axum::http::{ header, HeaderMap, HeaderValue, Method, StatusCode };
use axum::response::Response;
use axum::routing::any;
use axum::Router;

use crate::auth::AuthUser;
use crate::config::Config;
use crate::error::{ ApiError, ApiResult };
use crate::state::AppState;
use crate::{ log_error, log_warn };


/**
* service-portfolio handles every portfolio route and service-watchlist every watchlist route. server checks the user's
* login, then passes the request on unchanged with the service key and the user's id, and returns the response as it is.
*/
pub fn router() -> Router<AppState>
{
	Router::new().route("/", any(forward)).route("/*path", any(forward))
}


/// /api/portfolio/... and /api/watchlist/... -> the same path on the owning service, without /api
async fn forward(
	State(state): State<AppState>,
	AuthUser(user): AuthUser,
	method: Method,
	OriginalUri(uri): OriginalUri,
	headers: HeaderMap,
	body: Bytes,
) -> ApiResult<Response>
{
	let path_and_query: &str = uri.path_and_query().map(|p| p.as_str()).unwrap_or("/api/portfolio");
	let path_and_query: &str = path_and_query.strip_prefix("/api").unwrap_or(path_and_query);

	let config: &Config = &state.config;

	// service-portfolio served the watchlists before service-watchlist did, and still does until that one is configured
	let (label, setting, service_url, service_key) = match (&config.service_watchlist_url, &config.service_watchlist_key)
	{
		(Some(url), Some(key)) if path_and_query.starts_with("/watchlist") =>
		{
			("Watchlist service", "APP__SERVICE_WATCHLIST", url, key)
		}
		_ => match (&config.service_portfolio_url, &config.service_portfolio_key)
		{
			(Some(url), Some(key)) => ("Portfolio service", "APP__SERVICE_PORTFOLIO", url, key),
			_ => return Err(ApiError::ServiceUnavailable("Portfolio service is not configured".to_string())),
		},
	};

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
			log_warn!("{} request failed: {}", label, error);

			ApiError::ServiceUnavailable(format!("{} is unavailable", label))
		}
	)?;

	let status: StatusCode = response.status();

	// The user's login was already checked here, so a 401 means service-portfolio rejected our service key
	if status == StatusCode::UNAUTHORIZED
	{
		log_error!("{} rejected the service key. Check {}__KEY", label, setting);

		return Err(ApiError::ServiceUnavailable(format!("{} is unavailable", label)));
	}

	let content_type: Option<HeaderValue> = response.headers().get(header::CONTENT_TYPE).cloned();

	let bytes: Bytes = response.bytes().await.map_err(
		|error|
		{
			log_warn!("{} response failed: {}", label, error);

			ApiError::ServiceUnavailable(format!("{} is unavailable", label))
		}
	)?;

	let mut builder = Response::builder().status(status);

	if let Some(content_type) = content_type
	{
		builder = builder.header(header::CONTENT_TYPE, content_type);
	}

	builder.body(Body::from(bytes)).map_err(|error| ApiError::Internal(error.to_string()))
}


/**
* Needs TEST_DATABASE_URL. Run with: cargo test -- --ignored --test-threads=1
*/
#[cfg(test)]
mod tests
{
	use axum::http::Request;
	use axum::routing::get;
	use sqlx::mysql::MySqlPoolOptions;
	use sqlx::MySqlPool;
	use tokio::net::TcpListener;
	use tower::ServiceExt;

	use super::*;
	use crate::auth::issue_token;
	use crate::database::table_user;
	use crate::database_schema;


	/**
	* A service that answers every GET with its own name. Returns its URL.
	*/
	async fn fake_service(name: &'static str) -> String
	{
		let app: Router = Router::new().route("/*path", get(move || async move { name }));

		let listener: TcpListener = TcpListener::bind("127.0.0.1:0").await.unwrap();
		let url: String = format!("http://{}", listener.local_addr().unwrap());

		tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });

		url
	}

	async fn answered_by(db: &MySqlPool, config: Config, path: &str, token: &str) -> String
	{
		let state: AppState = AppState::new(db.clone(), config).unwrap();

		let request = Request::builder().uri(path).header("authorization", format!("Bearer {}", token)).body(
			Body::empty()
		).unwrap();

		let response = crate::route::router(state).oneshot(request).await.unwrap();
		let bytes: Bytes = axum::body::to_bytes(response.into_body(), usize::MAX).await.unwrap();

		String::from_utf8_lossy(&bytes).to_string()
	}

	#[tokio::test]
	#[ignore]
	async fn watchlists_go_to_service_watchlist_once_it_is_configured()
	{
		let database_url: String = std::env::var("TEST_DATABASE_URL").unwrap();

		std::env::set_var("APP__SECRET_KEY", "a-secret-key-that-is-long-enough-for-tests");
		std::env::set_var("APP__DATABASE__URL", &database_url);

		let db: MySqlPool = MySqlPoolOptions::new().connect(&database_url).await.unwrap();

		database_schema::prepare(&db).await.unwrap();

		sqlx::query("DELETE FROM user WHERE email = 'forward-test@example.com'").execute(&db).await.unwrap();

		let user_id: u64 = table_user::insert(&db, "forward-test@example.com", "x").await.unwrap();
		let user = table_user::select_by_id(&db, user_id as i32).await.unwrap().unwrap();
		let token: String = issue_token(&user, "a-secret-key-that-is-long-enough-for-tests", false).unwrap();

		let cases: [(bool, &str, &str); 3] = [
			(false, "/api/watchlist/1", "portfolio"),
			(true, "/api/watchlist/1", "watchlist"),
			(true, "/api/portfolio/1", "portfolio"),
		];

		for (configured, path, expected) in cases
		{
			let mut config: Config = Config::from_env().unwrap();
			config.secret_key = "a-secret-key-that-is-long-enough-for-tests".to_string();
			config.service_portfolio_url = Some(fake_service("portfolio").await);
			config.service_portfolio_key = Some("key".to_string());
			config.service_watchlist_url = if configured { Some(fake_service("watchlist").await) } else { None };
			config.service_watchlist_key = configured.then(|| "key".to_string());

			assert_eq!(answered_by(&db, config, path, &token).await, expected, "{}", path);
		}

		sqlx::query("DELETE FROM user WHERE id = ?").bind(user_id).execute(&db).await.unwrap();
	}
}
