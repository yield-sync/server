use axum::extract::rejection::{ JsonRejection, PathRejection, QueryRejection };
use axum::http::StatusCode;
use axum::response::{ IntoResponse, Response };
use axum::Json;
use serde_json::json;


/**
* Every error the API returns. The body is always `{ "error": "<message>" }`.
*
* Internal and upstream errors are logged in full but only a generic message is returned, so database and third-party
* details never leak to clients.
*/
#[derive(Debug)]
pub enum ApiError
{
	BadRequest(String),
	Unauthorized(String),
	Forbidden(String),
	NotFound(String),
	Conflict(String),
	TooManyRequests(String),
	ServiceUnavailable(String),
	/// A third-party API failed
	BadGateway(String),
	Internal(String),
}


pub type ApiResult<T> = Result<T, ApiError>;


impl ApiError
{
	pub fn bad_request(message: impl Into<String>) -> Self
	{
		ApiError::BadRequest(message.into())
	}

	pub fn not_found(message: impl Into<String>) -> Self
	{
		ApiError::NotFound(message.into())
	}

	pub fn conflict(message: impl Into<String>) -> Self
	{
		ApiError::Conflict(message.into())
	}

	pub fn forbidden(message: impl Into<String>) -> Self
	{
		ApiError::Forbidden(message.into())
	}

	pub fn unauthorized(message: impl Into<String>) -> Self
	{
		ApiError::Unauthorized(message.into())
	}
}


impl IntoResponse for ApiError
{
	fn into_response(self) -> Response
	{
		let (status, message) = match self
		{
			ApiError::BadRequest(m) => (StatusCode::BAD_REQUEST, m),
			ApiError::Unauthorized(m) => (StatusCode::UNAUTHORIZED, m),
			ApiError::Forbidden(m) => (StatusCode::FORBIDDEN, m),
			ApiError::NotFound(m) => (StatusCode::NOT_FOUND, m),
			ApiError::Conflict(m) => (StatusCode::CONFLICT, m),
			ApiError::TooManyRequests(m) => (StatusCode::TOO_MANY_REQUESTS, m),
			ApiError::ServiceUnavailable(m) => (StatusCode::SERVICE_UNAVAILABLE, m),
			ApiError::BadGateway(m) =>
			{
				crate::log_warn!("Upstream error: {}", m);

				(StatusCode::BAD_GATEWAY, "An external data provider failed. Please try again later.".to_string())
			}
			ApiError::Internal(m) =>
			{
				crate::log_error!("Internal error: {}", m);

				(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error".to_string())
			}
		};

		(status, Json(json!({ "error": message }))).into_response()
	}
}


impl From<sqlx::Error> for ApiError
{
	fn from(error: sqlx::Error) -> Self
	{
		if let sqlx::Error::Database(db_error) = &error
		{
			// Triggers raise SQLSTATE 45000 with a user-facing message (e.g. allocation over 100%)
			if db_error.code().as_deref() == Some("45000")
			{
				let message: String = db_error.message().trim_start_matches(|c: char| c != ']').trim_start_matches(
					']'
				).trim().to_string();

				return ApiError::BadRequest(if message.is_empty() { db_error.message().to_string() } else { message });
			}

			if db_error.is_unique_violation()
			{
				return ApiError::Conflict("Already exists".to_string());
			}

			if db_error.is_check_violation()
			{
				return ApiError::BadRequest("A value is out of range".to_string());
			}

			if db_error.is_foreign_key_violation()
			{
				return ApiError::BadRequest("A referenced value does not exist".to_string());
			}
		}

		ApiError::Internal(error.to_string())
	}
}

impl From<JsonRejection> for ApiError
{
	fn from(rejection: JsonRejection) -> Self
	{
		ApiError::BadRequest(format!("Invalid JSON body: {}", rejection.body_text()))
	}
}

impl From<PathRejection> for ApiError
{
	fn from(rejection: PathRejection) -> Self
	{
		ApiError::BadRequest(format!("Invalid path parameter: {}", rejection.body_text()))
	}
}

impl From<QueryRejection> for ApiError
{
	fn from(rejection: QueryRejection) -> Self
	{
		ApiError::BadRequest(format!("Invalid query parameter: {}", rejection.body_text()))
	}
}

impl From<reqwest::Error> for ApiError
{
	fn from(error: reqwest::Error) -> Self
	{
		ApiError::BadGateway(error.to_string())
	}
}


/**
* Extractors that turn axum's plain-text rejections into JSON ApiErrors
*/
#[derive(axum::extract::FromRequest)]
#[from_request(via(axum::Json), rejection(ApiError))]
pub struct JsonBody<T>(pub T);

#[derive(axum::extract::FromRequestParts)]
#[from_request(via(axum::extract::Path), rejection(ApiError))]
pub struct PathParam<T>(pub T);

#[derive(axum::extract::FromRequestParts)]
#[from_request(via(axum::extract::Query), rejection(ApiError))]
pub struct QueryParam<T>(pub T);
