use axum::extract::State;
use axum::http::StatusCode;
use axum::middleware::from_fn_with_state;
use axum::routing::{ get, post, put };
use axum::{ Json, Router };
use chrono::{ Duration, Utc };
use serde::Deserialize;
use serde_json::{ json, Value };

use crate::auth::{ issue_token, AuthUser, AuthUserAllowUnverified };
use crate::database::table_user::{ self, PinTable, UserRow };
use crate::error::{ ApiError, ApiResult, JsonBody };
use crate::external::brevo;
use crate::rate_limit;
use crate::state::AppState;
use crate::util::sanitize::{ generate_pin, is_valid_password, sanitize_email, sanitize_pin };
use crate::log_error;


const ERROR_INVALID_PASSWORD: &str =
	"Password must be ASCII, longer than 8 characters, and contain a special character";

const BCRYPT_COST: u32 = 10;

/// Pin attempts before the pin is deleted (the tables CHECK attempts <= 3)
const MAX_PIN_ATTEMPTS: u8 = 3;

const VERIFICATION_PIN_LIFETIME_HOURS: i64 = 24;

const RECOVERY_PIN_LIFETIME_MINUTES: i64 = 30;


#[derive(Deserialize)]
struct Credentials
{
	email: String,
	password: String,
}

#[derive(Deserialize)]
struct PasswordUpdate
{
	password: String,
	password_new: String,
}

#[derive(Deserialize)]
struct PinBody
{
	pin: String,
}

#[derive(Deserialize)]
struct EmailBody
{
	email: String,
}

#[derive(Deserialize)]
struct Recover
{
	email: String,
	pin: String,
	password_new: String,
}


pub fn router(state: AppState) -> Router<AppState>
{
	let email_limited: Router<AppState> = Router::new().route(
		"/verification/send",
		post(send_verification)
	).route(
		"/password-recovery/send",
		post(send_recovery)
	).route_layer(
		from_fn_with_state(state, rate_limit::email)
	);

	Router::new().route(
		"/",
		get(profile)
	).route(
		"/register",
		post(register)
	).route(
		"/login",
		post(login)
	).route(
		"/password",
		put(update_password)
	).route(
		"/verification/verify",
		post(verify)
	).route(
		"/password-recovery/recover",
		post(recover)
	).merge(
		email_limited
	)
}


async fn hash_password(password: String) -> ApiResult<String>
{
	tokio::task::spawn_blocking(move || bcrypt::hash(password, BCRYPT_COST)).await.map_err(
		|e| ApiError::Internal(e.to_string())
	)?.map_err(
		|e| ApiError::Internal(e.to_string())
	)
}

async fn verify_password(password: String, hash: String) -> ApiResult<bool>
{
	tokio::task::spawn_blocking(move || bcrypt::verify(password, &hash).unwrap_or(false)).await.map_err(
		|e| ApiError::Internal(e.to_string())
	)
}

/**
* Check a pin against the stored one. Wrong pins count attempts; the pin is deleted when it expires or runs out of
* attempts.
*/
async fn consume_pin(state: &AppState, table: PinTable, user_id: i32, pin: &str, lifetime: Duration) -> ApiResult<()>
{
	let pin: String = sanitize_pin(pin).ok_or_else(|| ApiError::bad_request("Pin must be 6 letters or digits"))?;

	let stored = table_user::select_pin(&state.db, table, user_id).await?.ok_or_else(
		|| ApiError::bad_request("No pin pending. Request a new one.")
	)?;

	if Utc::now().naive_utc() - stored.created > lifetime
	{
		table_user::delete_pin(&state.db, table, user_id).await?;

		return Err(ApiError::bad_request("Pin expired. Request a new one."));
	}

	if !stored.pin.eq_ignore_ascii_case(&pin)
	{
		if stored.attempts + 1 >= MAX_PIN_ATTEMPTS
		{
			table_user::delete_pin(&state.db, table, user_id).await?;

			return Err(ApiError::TooManyRequests("Invalid pin and attempts exceeded. Request a new one.".to_string()));
		}

		table_user::increment_pin_attempts(&state.db, table, user_id).await?;

		return Err(ApiError::bad_request("Invalid pin"));
	}

	table_user::delete_pin(&state.db, table, user_id).await?;

	Ok(())
}


/// GET /api/user
async fn profile(AuthUser(user): AuthUser) -> Json<UserRow>
{
	Json(user)
}

/// POST /api/user/register
async fn register(
	State(state): State<AppState>,
	JsonBody(body): JsonBody<Credentials>,
) -> ApiResult<(StatusCode, Json<Value>)>
{
	if !state.config.enable_user_creation
	{
		return Err(ApiError::ServiceUnavailable("Creating a user is not available at the moment".to_string()));
	}

	let email: String = sanitize_email(&body.email).ok_or_else(|| ApiError::bad_request("Invalid email"))?;

	if !is_valid_password(&body.password)
	{
		return Err(ApiError::bad_request(ERROR_INVALID_PASSWORD));
	}

	if table_user::select_by_email(&state.db, &email).await?.is_some()
	{
		return Err(ApiError::conflict("This email is already being used"));
	}

	let hash: String = hash_password(body.password).await?;

	table_user::insert(&state.db, &email, &hash).await?;

	Ok((StatusCode::CREATED, Json(json!({ "message": "User created" }))))
}

/// POST /api/user/login
async fn login(State(state): State<AppState>, JsonBody(body): JsonBody<Credentials>) -> ApiResult<Json<Value>>
{
	let invalid = || ApiError::unauthorized("Invalid email or password");

	let email: String = sanitize_email(&body.email).ok_or_else(invalid)?;

	let user: UserRow = table_user::select_by_email(&state.db, &email).await?.ok_or_else(invalid)?;

	if !verify_password(body.password, user.password.clone()).await?
	{
		return Err(invalid());
	}

	let token: String = issue_token(&user, &state.config.secret_key, state.config.production)?;

	Ok(Json(json!({ "token": token, "user": user })))
}

/// PUT /api/user/password
async fn update_password(
	State(state): State<AppState>,
	AuthUser(user): AuthUser,
	JsonBody(body): JsonBody<PasswordUpdate>,
) -> ApiResult<Json<Value>>
{
	if !is_valid_password(&body.password_new)
	{
		return Err(ApiError::bad_request(ERROR_INVALID_PASSWORD));
	}

	if !verify_password(body.password, user.password.clone()).await?
	{
		return Err(ApiError::unauthorized("Invalid password"));
	}

	let hash: String = hash_password(body.password_new).await?;

	table_user::set_password(&state.db, user.id, &hash).await?;

	Ok(Json(json!({ "message": "Password updated" })))
}

/// POST /api/user/verification/send
async fn send_verification(
	State(state): State<AppState>,
	AuthUserAllowUnverified(user): AuthUserAllowUnverified,
) -> ApiResult<(StatusCode, Json<Value>)>
{
	if user.verified
	{
		return Err(ApiError::conflict("Account is already verified"));
	}

	let pin: String = generate_pin();

	table_user::upsert_pin(&state.db, PinTable::Verification, user.id, &pin).await?;

	brevo::send_verification_email(&state, &user.email, &pin).await?;

	Ok((StatusCode::ACCEPTED, Json(json!({ "message": "Verification email sent" }))))
}

/// POST /api/user/verification/verify
async fn verify(
	State(state): State<AppState>,
	AuthUserAllowUnverified(user): AuthUserAllowUnverified,
	JsonBody(body): JsonBody<PinBody>,
) -> ApiResult<Json<Value>>
{
	if user.verified
	{
		return Err(ApiError::conflict("Account is already verified"));
	}

	let lifetime: Duration = Duration::hours(VERIFICATION_PIN_LIFETIME_HOURS);

	consume_pin(&state, PinTable::Verification, user.id, &body.pin, lifetime).await?;

	table_user::set_verified(&state.db, user.id).await?;

	Ok(Json(json!({ "message": "Email verified" })))
}

/**
* POST /api/user/password-recovery/send
*
* Always answers the same way so the endpoint cannot be used to discover which emails have accounts.
*/
async fn send_recovery(
	State(state): State<AppState>,
	JsonBody(body): JsonBody<EmailBody>,
) -> ApiResult<(StatusCode, Json<Value>)>
{
	let email: String = sanitize_email(&body.email).ok_or_else(|| ApiError::bad_request("Invalid email"))?;

	if let Some(user) = table_user::select_by_email(&state.db, &email).await?
	{
		let pin: String = generate_pin();

		table_user::upsert_pin(&state.db, PinTable::Recovery, user.id, &pin).await?;

		if let Err(error) = brevo::send_recovery_email(&state, &email, &pin).await
		{
			log_error!("Failed to send recovery email to user {}: {:?}", user.id, error);
		}
	}

	let message: &str = "If an account exists for this email, a recovery pin was sent";

	Ok((StatusCode::ACCEPTED, Json(json!({ "message": message }))))
}

/// POST /api/user/password-recovery/recover
async fn recover(State(state): State<AppState>, JsonBody(body): JsonBody<Recover>) -> ApiResult<Json<Value>>
{
	if !is_valid_password(&body.password_new)
	{
		return Err(ApiError::bad_request(ERROR_INVALID_PASSWORD));
	}

	let email: String = sanitize_email(&body.email).ok_or_else(|| ApiError::bad_request("Invalid email"))?;

	let user: UserRow = table_user::select_by_email(&state.db, &email).await?.ok_or_else(
		|| ApiError::bad_request("No pin pending. Request a new one.")
	)?;

	let lifetime: Duration = Duration::minutes(RECOVERY_PIN_LIFETIME_MINUTES);

	consume_pin(&state, PinTable::Recovery, user.id, &body.pin, lifetime).await?;

	let hash: String = hash_password(body.password_new).await?;

	table_user::set_password(&state.db, user.id, &hash).await?;

	Ok(Json(json!({ "message": "Password updated" })))
}
