use chrono::NaiveDateTime;
use rust_decimal::Decimal;
use serde::Serialize;
use sqlx::{ FromRow, MySqlPool };


/// Supported candle timeframes, in minutes. The candle-generator service writes candles; this server only reads them.
pub const TIMEFRAMES: [u16; 6] = [1, 3, 5, 15, 60, 1440];



#[derive(Debug, FromRow, Serialize)]
pub struct Candle
{
	pub open: Decimal,
	pub close: Decimal,
	pub high: Decimal,
	pub low: Decimal,
	pub volume: i64,
	#[serde(serialize_with = "crate::util::time::ser_utc")]
	pub start: NaiveDateTime,
	#[serde(serialize_with = "crate::util::time::ser_utc")]
	pub end: NaiveDateTime,
	pub unix_ms_start: i64,
	pub unix_ms_end: i64,
}

/**
* Most recent `limit` candles, oldest first (chart order)
*/
pub async fn select_recent(
	db: &MySqlPool,
	asset_id: i32,
	timeframe: u16,
	limit: u32,
) -> Result<Vec<Candle>, sqlx::Error>
{
	sqlx::query_as::<_, Candle>(
		r#"
			SELECT * FROM (
				SELECT open, close, high, low, volume, start, end, unix_ms_start, unix_ms_end
				FROM asset_candle
				WHERE asset_id = ? AND timeframe = ?
				ORDER BY unix_ms_start DESC
				LIMIT ?
			) recent
			ORDER BY unix_ms_start ASC
		"#
	).bind(
		asset_id
	).bind(
		timeframe
	).bind(
		limit
	).fetch_all(
		db
	).await
}
