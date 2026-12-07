pub mod brevo;
pub mod coingecko;

use reqwest::{ RequestBuilder, StatusCode };
use serde_json::Value;

use crate::error::ApiError;


pub fn require_key<'a>(key: &'a Option<String>, provider: &str) -> Result<&'a str, ApiError>
{
	key.as_deref().ok_or_else(|| ApiError::ServiceUnavailable(format!("{} is not configured on this server", provider)))
}

/**
* Send a request and parse JSON. 404 -> NotFound, other failures -> BadGateway (logged, generic message to client).
*/
pub async fn send_json(request: RequestBuilder, provider: &str) -> Result<Value, ApiError>
{
	let response = request.send().await.map_err(|e| ApiError::BadGateway(format!("{}: {}", provider, e)))?;

	let status: StatusCode = response.status();

	if status == StatusCode::NOT_FOUND
	{
		return Err(ApiError::not_found(format!("Not found at {}", provider)));
	}

	if !status.is_success()
	{
		let body: String = response.text().await.unwrap_or_default();

		let excerpt: String = body.chars().take(300).collect();

		return Err(ApiError::BadGateway(format!("{} returned {}: {}", provider, status, excerpt)));
	}

	response.json::<Value>().await.map_err(
		|e| ApiError::BadGateway(format!("{} returned invalid JSON: {}", provider, e))
	)
}

/// Non-empty string field
pub fn str_field(value: &Value, key: &str) -> Option<String>
{
	value.get(key).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(str::to_string)
}
