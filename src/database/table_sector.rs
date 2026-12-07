use sqlx::MySqlPool;


pub async fn select_all(db: &MySqlPool) -> Result<Vec<String>, sqlx::Error>
{
	let rows: Vec<(String,)> = sqlx::query_as("SELECT sector FROM sector ORDER BY sector").fetch_all(db).await?;

	Ok(rows.into_iter().map(|r| r.0).collect())
}

pub async fn exists(db: &MySqlPool, sector: &str) -> Result<bool, sqlx::Error>
{
	let row: Option<(String,)> = sqlx::query_as("SELECT sector FROM sector WHERE sector = ?").bind(
		sector
	).fetch_optional(
		db
	).await?;

	Ok(row.is_some())
}
