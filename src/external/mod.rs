pub mod brevo;

use crate::error::ApiError;


pub fn require_key<'a>(key: &'a Option<String>, provider: &str) -> Result<&'a str, ApiError>
{
	key.as_deref().ok_or_else(|| ApiError::ServiceUnavailable(format!("{} is not configured on this server", provider)))
}
