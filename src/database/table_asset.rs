use sqlx::{ Executor, FromRow, MySql, MySqlPool };

use crate::util::cik::cik_variants;


#[derive(Debug, FromRow)]
pub struct SecurityKey
{
	pub asset_id: i32,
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
