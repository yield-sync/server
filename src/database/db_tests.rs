/*
* Database-backed tests. They need a yield_sync_v1 database loaded with tests/integration/seed.sql:
*
*	TEST_DATABASE_URL=mysql://root:password@127.0.0.1:3306/yield_sync_v1 cargo test -- --ignored --test-threads=1
*
* They modify data, so reload the seed before each run.
*/
use std::str::FromStr;

use rust_decimal::Decimal;
use sqlx::mysql::{ MySqlConnectOptions, MySqlPoolOptions };
use sqlx::MySqlPool;

use crate::database::{ table_asset_candle, table_cryptocurrency, table_earnings, table_stock };


async fn pool() -> MySqlPool
{
	let url: String = std::env::var("TEST_DATABASE_URL").expect("TEST_DATABASE_URL is required for ignored tests");

	let options = MySqlConnectOptions::from_str(&url).unwrap().timezone(Some("+00:00".to_string()));

	MySqlPoolOptions::new().max_connections(2).connect_with(options).await.unwrap()
}

fn d(value: &str) -> Decimal
{
	Decimal::from_str(value).unwrap()
}


#[tokio::test]
#[ignore]
async fn reads_seeded_data()
{
	let db: MySqlPool = pool().await;

	// Padded and unpadded CIKs resolve to the same security
	let aapl = table_stock::select_by_cik(&db, "0000320193").await.unwrap().unwrap();

	assert_eq!((aapl.cik.as_str(), aapl.symbol.as_deref()), ("320193", Some("AAPL")));
	assert_eq!((aapl.sic.as_deref(), aapl.website.as_deref()), (Some("3571"), Some("apple.com")));

	// A security without a security_profile row still loads, with its profile fields null
	let berkshire = table_stock::select_by_cik(&db, "1067983").await.unwrap().unwrap();

	assert_eq!((berkshire.sic, berkshire.website), (None, None));

	// Candles come back oldest first, newest `limit` kept
	let candles = table_asset_candle::select_recent(&db, aapl.asset_id, 1, 2).await.unwrap();

	let starts: Vec<i64> = candles.iter().map(|c| c.unix_ms_start).collect();

	assert_eq!(starts, vec![1_764_000_060_000, 1_764_000_120_000]);

	// Estimates merged with SEC actuals, newest first
	let earnings = table_earnings::select_by_cik(&db, "320193", 8).await.unwrap();

	assert_eq!(earnings.len(), 2);
	assert_eq!(earnings[1].eps_estimated, Some(d("1.43")));
}

#[tokio::test]
#[ignore]
async fn crypto_insert_rolls_back()
{
	let db: MySqlPool = pool().await;

	// Duplicate crypto insert fails without leaving an orphaned asset row
	table_cryptocurrency::insert(&db, "bitcoin", "btc", "Bitcoin", None, Some("Decentralized Protocol")).await.unwrap();

	assert!(table_cryptocurrency::insert(&db, "bitcoin", "btc", "Bitcoin", None, None).await.is_err());

	let orphans: (i64,) = sqlx::query_as(
		"SELECT COUNT(*) FROM asset a LEFT JOIN cryptocurrency c ON c.asset_id = a.id LEFT JOIN security s ON \
		s.asset_id = a.id WHERE c.asset_id IS NULL AND s.asset_id IS NULL"
	).fetch_one(
		&db
	).await.unwrap();

	assert_eq!(orphans.0, 0);

	let btc = table_cryptocurrency::select_by_id(&db, "bitcoin").await.unwrap().unwrap();

	assert_eq!((btc.sector.as_str(), btc.industry.as_str()), ("Other", "Decentralized Protocol"));
}
