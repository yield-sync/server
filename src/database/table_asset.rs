use sqlx::{ Executor, FromRow, MySql, MySqlPool };

use crate::util::cik::cik_variants;


pub const DEFAULT_SECTOR: &str = "Other";


#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AssetType
{
	Cryptocurrency,
}


impl AssetType
{
	pub fn as_str(self) -> &'static str
	{
		match self
		{
			AssetType::Cryptocurrency => "cryptocurrency",
		}
	}
}


#[derive(Debug, FromRow)]
pub struct SecurityKey
{
	pub asset_id: i32,
}



/**
* Insert an asset. sector / industry are foreign keys, so values missing from the reference tables fall back to the
* given defaults instead of failing the insert.
*
* Accepts any executor (the pool or a transaction).
*/
pub async fn insert<'e, E>(
	executor: E,
	name: &str,
	asset_type: AssetType,
	sector: Option<&str>,
	industry: Option<&str>,
	default_industry: &str,
) -> Result<i32, sqlx::Error>
where
	E: Executor<'e, Database = MySql>,
{
	let result = sqlx::query(
		r#"
			INSERT INTO asset (name, type, sector, industry)
			VALUES (
				?,
				?,
				COALESCE((SELECT s.sector FROM sector s WHERE s.sector = ?), ?),
				COALESCE((SELECT i.industry FROM industry i WHERE i.industry = ?), ?)
			)
		"#
	).bind(
		name
	).bind(
		asset_type.as_str()
	).bind(
		sector
	).bind(
		DEFAULT_SECTOR
	).bind(
		industry
	).bind(
		default_industry
	).execute(
		executor
	).await?;

	Ok(result.last_insert_id() as i32)
}

pub async fn delete(db: &MySqlPool, asset_id: i32) -> Result<bool, sqlx::Error>
{
	let result = sqlx::query("DELETE FROM asset WHERE id = ?").bind(asset_id).execute(db).await?;

	Ok(result.rows_affected() > 0)
}

pub async fn exists(db: &MySqlPool, asset_id: i32) -> Result<bool, sqlx::Error>
{
	let row: Option<(i32,)> = sqlx::query_as("SELECT id FROM asset WHERE id = ?").bind(asset_id).fetch_optional(
		db
	).await?;

	Ok(row.is_some())
}

/**
* Find a security by (normalized) CIK, matching the padded and unpadded stored forms
*/
pub async fn security_by_cik<'e, E>(executor: E, normalized_cik: &str) -> Result<Option<SecurityKey>, sqlx::Error>
where
	E: Executor<'e, Database = MySql>,
{
	let (unpadded, padded) = cik_variants(normalized_cik);

	sqlx::query_as::<_, SecurityKey>("SELECT asset_id FROM security WHERE cik IN (?, ?) LIMIT 1").bind(
		unpadded
	).bind(
		padded
	).fetch_optional(
		executor
	).await
}

pub async fn asset_id_by_coingecko_id(db: &MySqlPool, coingecko_id: &str) -> Result<Option<i32>, sqlx::Error>
{
	let row: Option<(i32,)> = sqlx::query_as("SELECT asset_id FROM cryptocurrency WHERE coingecko_id = ?").bind(
		coingecko_id
	).fetch_optional(
		db
	).await?;

	Ok(row.map(|r| r.0))
}
