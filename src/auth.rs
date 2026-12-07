use axum::async_trait;
use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use chrono::{ Duration, Utc };
use jsonwebtoken::{ decode, encode, DecodingKey, EncodingKey, Header, Validation };
use serde::{ Deserialize, Serialize };

use crate::database::table_user::{ self, UserRow };
use crate::error::ApiError;
use crate::state::AppState;


/// Unverified accounts may use the API for this long after creation
const UNVERIFIED_GRACE_DAYS: i64 = 5;


/**
* JWT claims. Only `id` is trusted: admin/verified are always read from the database so a stale token cannot keep
* privileges. Tokens issued by the TypeScript server carry extra fields (email, admin, verified) which are ignored.
*/
#[derive(Debug, Serialize, Deserialize)]
pub struct Claims
{
	pub id: i32,
	pub email: String,
	pub exp: i64,
	pub iat: i64,
}


pub fn issue_token(user: &UserRow, secret: &str, production: bool) -> Result<String, ApiError>
{
	let now = Utc::now();

	let lifetime: Duration = if production { Duration::days(7) } else { Duration::days(100) };

	let claims = Claims
	{
		id: user.id,
		email: user.email.clone(),
		iat: now.timestamp(),
		exp: (now + lifetime).timestamp(),
	};

	encode(&Header::default(), &claims, &EncodingKey::from_secret(secret.as_bytes())).map_err(
		|e| ApiError::Internal(format!("Failed to sign token: {}", e))
	)
}


#[derive(Deserialize)]
struct IdClaim
{
	id: i32,
}


async fn user_from_parts(parts: &Parts, state: &AppState) -> Result<UserRow, ApiError>
{
	let token: &str = parts.headers.get("authorization").and_then(|v| v.to_str().ok()).and_then(
		|v| v.strip_prefix("Bearer ")
	).map(
		str::trim
	).ok_or_else(
		|| ApiError::unauthorized("Missing or invalid Authorization header")
	)?;

	let claim: IdClaim = decode::<IdClaim>(
		token,
		&DecodingKey::from_secret(state.config.secret_key.as_bytes()),
		&Validation::default(),
	).map_err(
		|_| ApiError::unauthorized("Invalid or expired token")
	)?.claims;

	table_user::select_by_id(&state.db, claim.id).await?.ok_or_else(|| ApiError::unauthorized("User not found"))
}

fn check_grace_period(user: &UserRow) -> Result<(), ApiError>
{
	if !user.verified && Utc::now().naive_utc() - user.created >= Duration::days(UNVERIFIED_GRACE_DAYS)
	{
		return Err(
			ApiError::forbidden(
				format!(
					"{} days have passed since account creation. Please verify your account.",
					UNVERIFIED_GRACE_DAYS,
				)
			)
		);
	}

	Ok(())
}


/**
* Authenticated user. Unverified accounts are rejected once the grace period is over.
*/
pub struct AuthUser(pub UserRow);

/**
* Authenticated user, verified or not (for the verification routes themselves)
*/
pub struct AuthUserAllowUnverified(pub UserRow);

/**
* Authenticated admin
*/
#[allow(dead_code)]
pub struct AdminUser(pub UserRow);


#[async_trait]
impl FromRequestParts<AppState> for AuthUser
{
	type Rejection = ApiError;


	async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection>
	{
		let user: UserRow = user_from_parts(parts, state).await?;

		check_grace_period(&user)?;

		Ok(AuthUser(user))
	}
}

#[async_trait]
impl FromRequestParts<AppState> for AuthUserAllowUnverified
{
	type Rejection = ApiError;


	async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection>
	{
		Ok(AuthUserAllowUnverified(user_from_parts(parts, state).await?))
	}
}

#[async_trait]
impl FromRequestParts<AppState> for AdminUser
{
	type Rejection = ApiError;


	async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection>
	{
		let user: UserRow = user_from_parts(parts, state).await?;

		check_grace_period(&user)?;

		if !user.admin
		{
			return Err(ApiError::forbidden("Admin access required"));
		}

		Ok(AdminUser(user))
	}
}
