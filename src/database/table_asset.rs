use sqlx::MySqlPool;


pub async fn delete(db: &MySqlPool, asset_id: i32) -> Result<bool, sqlx::Error>
{
	let result = sqlx::query("DELETE FROM asset WHERE id = ?").bind(asset_id).execute(db).await?;

	Ok(result.rows_affected() > 0)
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
