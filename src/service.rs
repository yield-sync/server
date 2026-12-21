use axum::http::{ Method, StatusCode };
use serde_json::Value;

use crate::config::Config;
use crate::error::{ ApiError, ApiResult };
use crate::state::AppState;
use crate::{ log_error, log_warn };


/**
* Another Yield Sync service this server calls
*/
pub struct Service<'a>
{
	/// In messages to the client, e.g. "Cryptocurrency service"
	pub label: &'a str,

	/// Its settings, e.g. "APP__SERVICE_CRYPTOCURRENCY" for APP__SERVICE_CRYPTOCURRENCY__URL / __KEY
	pub setting: &'a str,

	pub url: Option<&'a str>,
	pub key: Option<&'a str>,
}


pub fn asset(config: &Config) -> Service<'_>
{
	Service
	{
		label: "Asset service",
		setting: "APP__SERVICE_ASSET",
		url: config.service_asset_url.as_deref(),
		key: config.service_asset_key.as_deref(),
	}
}

pub fn cryptocurrency(config: &Config) -> Service<'_>
{
	Service
	{
		label: "Cryptocurrency service",
		setting: "APP__SERVICE_CRYPTOCURRENCY",
		url: config.service_cryptocurrency_url.as_deref(),
		key: config.service_cryptocurrency_key.as_deref(),
	}
}

pub fn security(config: &Config) -> Service<'_>
{
	Service
	{
		label: "Security service",
		setting: "APP__SERVICE_SECURITY",
		url: config.service_security_url.as_deref(),
		key: config.service_security_key.as_deref(),
	}
}

/**
* Calls a service with its key and returns its status and JSON answer (null for an empty one).
*
* The service's 400, 404 and 409 come back as the same error with its message, and its 502 (a third party like
* CoinGecko failed) as BadGateway. Anything else, including the service being down or not configured, is a 503.
*/
pub async fn call(
	state: &AppState,
	service: Service<'_>,
	method: Method,
	path: &str,
	query: &[(&str, String)],
	body: Option<Value>,
) -> ApiResult<(StatusCode, Value)>
{
	let unavailable = || ApiError::ServiceUnavailable(format!("{} is unavailable", service.label));

	let (url, key) = match (service.url, service.key)
	{
		(Some(url), Some(key)) => (url, key),
		_ => return Err(ApiError::ServiceUnavailable(format!("{} is not configured", service.label))),
	};

	let mut request = state.http.request(method, format!("{}{}", url, path)).bearer_auth(key).query(query);

	if let Some(body) = body
	{
		request = request.json(&body);
	}

	let response = request.send().await.map_err(
		|error|
		{
			log_warn!("{} request failed: {}", service.label, error);

			unavailable()
		}
	)?;

	let status: StatusCode = response.status();

	let text: String = response.text().await.map_err(
		|error|
		{
			log_warn!("{} response failed: {}", service.label, error);

			unavailable()
		}
	)?;

	match status
	{
		status if status.is_success() =>
		{
			if text.is_empty()
			{
				return Ok((status, Value::Null));
			}

			let value: Value = serde_json::from_str(&text).map_err(
				|error|
				{
					log_error!("{} answered with invalid JSON: {}", service.label, error);

					unavailable()
				}
			)?;

			Ok((status, value))
		}
		StatusCode::BAD_REQUEST => Err(ApiError::BadRequest(text)),
		StatusCode::NOT_FOUND => Err(ApiError::NotFound(text)),
		StatusCode::CONFLICT => Err(ApiError::Conflict(text)),
		StatusCode::BAD_GATEWAY => Err(ApiError::BadGateway(text)),
		// The user's login was already checked here, so a 401 means the service rejected our key
		StatusCode::UNAUTHORIZED =>
		{
			log_error!("{} rejected the service key. Check {}__KEY", service.label, service.setting);

			Err(unavailable())
		}
		status =>
		{
			log_error!("{} answered {}: {}", service.label, status, text);

			Err(unavailable())
		}
	}
}


#[cfg(test)]
mod tests
{
	use axum::extract::Query;
	use axum::http::HeaderMap;
	use axum::routing::get;
	use axum::{ Json, Router };
	use serde_json::json;
	use sqlx::mysql::MySqlPoolOptions;
	use tokio::net::TcpListener;

	use super::*;


	const KEY: &str = "test-key";

	/**
	* A stand-in service: /echo answers with the key and query it got, /status/:code answers with that status and a
	* message, /empty answers 204
	*/
	async fn fake_service() -> String
	{
		let router: Router = Router::new().route(
			"/echo",
			get(
				|headers: HeaderMap, Query(query): Query<std::collections::HashMap<String, String>>| async move
				{
					let authorization: Option<&str> = headers.get("authorization").and_then(|v| v.to_str().ok());

					Json(json!({ "authorization": authorization, "q": query.get("q") }))
				}
			),
		).route(
			"/status/:code",
			get(
				|axum::extract::Path(code): axum::extract::Path<u16>| async move
				{
					(StatusCode::from_u16(code).unwrap(), format!("answered {}", code))
				}
			),
		).route(
			"/empty",
			get(|| async { StatusCode::NO_CONTENT }),
		);

		let listener: TcpListener = TcpListener::bind("127.0.0.1:0").await.unwrap();

		let url: String = format!("http://{}", listener.local_addr().unwrap());

		tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });

		url
	}

	fn state() -> AppState
	{
		std::env::set_var("APP__SECRET_KEY", "a-secret-key-that-is-long-enough-for-tests");
		std::env::set_var("APP__DATABASE__URL", "mysql://nobody@127.0.0.1:1/none");

		let config: Config = Config::from_env().unwrap();

		AppState::new(MySqlPoolOptions::new().connect_lazy("mysql://nobody@127.0.0.1:1/none").unwrap(), config).unwrap()
	}

	fn service(url: Option<&str>) -> Service<'_>
	{
		Service { label: "Test service", setting: "APP__SERVICE_TEST", url, key: Some(KEY) }
	}

	#[tokio::test]
	async fn sends_the_key_and_query_and_returns_the_json()
	{
		let url: String = fake_service().await;

		let (status, value) = call(
			&state(),
			service(Some(&url)),
			Method::GET,
			"/echo",
			&[("q", "two words".to_string())],
			None,
		).await.unwrap();

		assert_eq!(status, StatusCode::OK);
		assert_eq!(value, json!({ "authorization": "Bearer test-key", "q": "two words" }));

		let (status, value) = call(&state(), service(Some(&url)), Method::GET, "/empty", &[], None).await.unwrap();

		assert_eq!((status, value), (StatusCode::NO_CONTENT, Value::Null));
	}

	#[tokio::test]
	async fn passes_the_services_errors_on_and_turns_the_rest_into_503()
	{
		let url: String = fake_service().await;

		let error = |code: u16| -> String { format!("/status/{}", code) };

		let mapped: Vec<(u16, StatusCode)> = vec![
			(400, StatusCode::BAD_REQUEST),
			(404, StatusCode::NOT_FOUND),
			(409, StatusCode::CONFLICT),
			(502, StatusCode::BAD_GATEWAY),
			(401, StatusCode::SERVICE_UNAVAILABLE),
			(500, StatusCode::SERVICE_UNAVAILABLE),
			(503, StatusCode::SERVICE_UNAVAILABLE),
		];

		for (code, expected) in mapped
		{
			let result = call(&state(), service(Some(&url)), Method::GET, &error(code), &[], None).await;

			let response = axum::response::IntoResponse::into_response(result.unwrap_err());

			assert_eq!(response.status(), expected, "the service answered {}", code);
		}

		match call(&state(), service(Some(&url)), Method::GET, &error(404), &[], None).await
		{
			Err(ApiError::NotFound(message)) => assert_eq!(message, "answered 404", "the service's message is kept"),
			_ => panic!("expected a 404"),
		}
	}

	#[tokio::test]
	async fn answers_503_when_the_service_is_down_or_not_configured()
	{
		for url in [Some("http://127.0.0.1:1"), None]
		{
			let result = call(&state(), service(url), Method::GET, "/echo", &[], None).await;

			assert!(matches!(result, Err(ApiError::ServiceUnavailable(_))), "{:?}", url);
		}
	}
}
