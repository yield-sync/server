use chrono::NaiveDateTime;
use sqlx::MySqlPool;


/**
* @returns when the query was last refreshed from CoinGecko, or None if never
*/
pub async fn last_updated(db: &MySqlPool, query: &str) -> Result<Option<NaiveDateTime>, sqlx::Error>
{
	let row: Option<(NaiveDateTime,)> = sqlx::query_as(
		"SELECT last_updated FROM query_cryptocurrency WHERE query = ?"
	).bind(
		query
	).fetch_optional(
		db
	).await?;

	Ok(row.map(|r| r.0))
}

pub async fn touch(db: &MySqlPool, query: &str) -> Result<(), sqlx::Error>
{
	sqlx::query(
		r#"
			INSERT INTO query_cryptocurrency (query, last_updated) VALUES (?, UTC_TIMESTAMP())
			ON DUPLICATE KEY UPDATE last_updated = UTC_TIMESTAMP()
		"#
	).bind(
		query
	).execute(
		db
	).await?;

	Ok(())
}
