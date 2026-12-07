use chrono::NaiveDateTime;
use serde::Serialize;
use sqlx::{ FromRow, MySqlPool };


#[derive(Debug, Clone, FromRow, Serialize)]
pub struct UserRow
{
	pub id: i32,
	pub email: String,
	#[serde(skip_serializing)]
	pub password: String,
	pub admin: bool,
	pub verified: bool,
	#[serde(serialize_with = "crate::util::time::ser_utc")]
	pub created: NaiveDateTime,
}

#[derive(Debug, FromRow)]
pub struct PinRow
{
	pub pin: String,
	pub attempts: u8,
	pub created: NaiveDateTime,
}


/**
* Tables holding one-time pins: user_verification and user_recovery have the same shape (user_id UNIQUE)
*/
#[derive(Debug, Clone, Copy)]
pub enum PinTable
{
	Verification,
	Recovery,
}


impl PinTable
{
	fn name(self) -> &'static str
	{
		match self
		{
			PinTable::Verification => "user_verification",
			PinTable::Recovery => "user_recovery",
		}
	}
}


const SELECT_USER: &str = "SELECT id, email, password, admin, verified, created FROM user";


pub async fn select_by_id(db: &MySqlPool, id: i32) -> Result<Option<UserRow>, sqlx::Error>
{
	sqlx::query_as::<_, UserRow>(&format!("{} WHERE id = ?", SELECT_USER)).bind(id).fetch_optional(db).await
}

pub async fn select_by_email(db: &MySqlPool, email: &str) -> Result<Option<UserRow>, sqlx::Error>
{
	sqlx::query_as::<_, UserRow>(&format!("{} WHERE email = ?", SELECT_USER)).bind(email).fetch_optional(db).await
}

pub async fn insert(db: &MySqlPool, email: &str, password_hash: &str) -> Result<u64, sqlx::Error>
{
	let result = sqlx::query("INSERT INTO user (email, password) VALUES (?, ?)").bind(email).bind(
		password_hash
	).execute(
		db
	).await?;

	Ok(result.last_insert_id())
}

pub async fn set_verified(db: &MySqlPool, id: i32) -> Result<(), sqlx::Error>
{
	sqlx::query("UPDATE user SET verified = 1 WHERE id = ?").bind(id).execute(db).await?;

	Ok(())
}

pub async fn set_password(db: &MySqlPool, id: i32, password_hash: &str) -> Result<(), sqlx::Error>
{
	sqlx::query("UPDATE user SET password = ? WHERE id = ?").bind(password_hash).bind(id).execute(db).await?;

	Ok(())
}

/**
* Replace any existing pin for the user with a fresh one (attempts reset to 0)
*/
pub async fn upsert_pin(db: &MySqlPool, table: PinTable, user_id: i32, pin: &str) -> Result<(), sqlx::Error>
{
	sqlx::query(
		&format!(
			r#"
				INSERT INTO {} (user_id, pin, attempts, created)
				VALUES (?, ?, 0, UTC_TIMESTAMP())
				ON DUPLICATE KEY UPDATE pin = VALUES(pin), attempts = 0, created = UTC_TIMESTAMP()
			"#,
			table.name()
		)
	).bind(
		user_id
	).bind(
		pin
	).execute(
		db
	).await?;

	Ok(())
}

pub async fn select_pin(db: &MySqlPool, table: PinTable, user_id: i32) -> Result<Option<PinRow>, sqlx::Error>
{
	sqlx::query_as::<_, PinRow>(&format!("SELECT pin, attempts, created FROM {} WHERE user_id = ?", table.name())).bind(
		user_id
	).fetch_optional(
		db
	).await
}

pub async fn increment_pin_attempts(db: &MySqlPool, table: PinTable, user_id: i32) -> Result<(), sqlx::Error>
{
	sqlx::query(&format!("UPDATE {} SET attempts = attempts + 1 WHERE user_id = ?", table.name())).bind(
		user_id
	).execute(
		db
	).await?;

	Ok(())
}

pub async fn delete_pin(db: &MySqlPool, table: PinTable, user_id: i32) -> Result<(), sqlx::Error>
{
	sqlx::query(&format!("DELETE FROM {} WHERE user_id = ?", table.name())).bind(user_id).execute(db).await?;

	Ok(())
}
