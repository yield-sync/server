use chrono::NaiveDateTime;
use serde::Serialize;
use sqlx::{ FromRow, MySqlPool };

use crate::database::table_asset::{ self, AssetType };


/// "Decentralized Protocol" is an industry, not a sector, in the v1 reference data
pub const DEFAULT_CRYPTOCURRENCY_INDUSTRY: &str = "Decentralized Protocol";


#[derive(Debug, FromRow, Serialize)]
pub struct Cryptocurrency
{
	pub asset_id: i32,
	/// CoinGecko id
	pub id: String,
	pub symbol: String,
	pub name: String,
	pub sector: String,
	pub industry: String,
	#[serde(serialize_with = "crate::util::time::ser_utc")]
	pub updated_at: NaiveDateTime,
}


const SELECT_CRYPTOCURRENCY: &str = r#"
	SELECT c.asset_id, c.coingecko_id AS id, c.symbol, a.name, a.sector, a.industry, a.updated_at
	FROM cryptocurrency c
	JOIN asset a ON a.id = c.asset_id
"#;


pub async fn select_by_id(db: &MySqlPool, coingecko_id: &str) -> Result<Option<Cryptocurrency>, sqlx::Error>
{
	sqlx::query_as::<_, Cryptocurrency>(&format!("{} WHERE c.coingecko_id = ?", SELECT_CRYPTOCURRENCY)).bind(
		coingecko_id
	).fetch_optional(
		db
	).await
}

/**
* Symbol prefix search; exact symbol matches first
*/
pub async fn search(db: &MySqlPool, symbol_prefix: &str, limit: u32) -> Result<Vec<Cryptocurrency>, sqlx::Error>
{
	sqlx::query_as::<_, Cryptocurrency>(
		&format!(
			"{} WHERE c.symbol LIKE ? ORDER BY c.symbol = ? DESC, CHAR_LENGTH(c.symbol), a.name LIMIT ?",
			SELECT_CRYPTOCURRENCY
		)
	).bind(
		format!("{}%", crate::util::sanitize::escape_like(symbol_prefix))
	).bind(
		symbol_prefix
	).bind(
		limit
	).fetch_all(
		db
	).await
}

/**
* Insert asset + cryptocurrency in one transaction (no orphaned asset if the second insert fails)
*/
pub async fn insert(
	db: &MySqlPool,
	coingecko_id: &str,
	symbol: &str,
	name: &str,
	sector: Option<&str>,
	industry: Option<&str>,
) -> Result<i32, sqlx::Error>
{
	let mut transaction = db.begin().await?;

	let asset_id: i32 = table_asset::insert(
		&mut *transaction,
		name,
		AssetType::Cryptocurrency,
		sector,
		industry,
		DEFAULT_CRYPTOCURRENCY_INDUSTRY,
	).await?;

	sqlx::query("INSERT INTO cryptocurrency (asset_id, coingecko_id, symbol) VALUES (?, ?, ?)").bind(asset_id).bind(
		coingecko_id
	).bind(
		symbol
	).execute(
		&mut *transaction
	).await?;

	transaction.commit().await?;

	Ok(asset_id)
}
