use serde_json::json;

use crate::error::ApiError;
use crate::external::require_key;
use crate::state::AppState;


const PROVIDER: &str = "Brevo";


async fn send(state: &AppState, to: &str, subject: &str, html: String) -> Result<(), ApiError>
{
	let key: &str = require_key(&state.config.api_brevo_key, PROVIDER)?;

	let response = state.http.post("https://api.brevo.com/v3/smtp/email").header("api-key", key).header(
		"accept",
		"application/json"
	).json(
		&json!({
			"sender": { "name": "Yield Sync", "email": format!("no-reply@{}", state.config.app_domain) },
			"to": [{ "email": to, "name": "Valued User" }],
			"subject": subject,
			"htmlContent": html,
		})
	).send().await?;

	if !response.status().is_success()
	{
		let status = response.status();
		let body: String = response.text().await.unwrap_or_default();

		return Err(ApiError::BadGateway(format!("{} returned {}: {}", PROVIDER, status, body)));
	}

	Ok(())
}

pub async fn send_verification_email(state: &AppState, to: &str, pin: &str) -> Result<(), ApiError>
{
	send(
		state,
		to,
		"Verify Email",
		format!(
			"<html><body><h1>Verify Your Account</h1><p>Use the pin below to verify your account.</p><h2>{}</h2>\
			</body></html>",
			pin
		),
	).await
}

pub async fn send_recovery_email(state: &AppState, to: &str, pin: &str) -> Result<(), ApiError>
{
	send(
		state,
		to,
		"Recover Your Account",
		format!(
			"<html><body><h1>Recover Your Account</h1><p>If you did NOT request to recover your account please \
			ignore this email. Do NOT share this pin with anyone; they may be trying to get unauthorized access to \
			your account.</p><h2>{}</h2><p>This pin expires in 30 minutes.</p></body></html>",
			pin
		),
	).await
}
