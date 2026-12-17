use chrono::{ NaiveDate, NaiveDateTime };
use rust_decimal::Decimal;
use serde::Serialize;
use sqlx::{ FromRow, MySqlPool };

use crate::util::cik::cik_variants;


#[derive(Debug, Clone, FromRow, Serialize)]
pub struct Ticker
{
	pub ticker: String,
	pub exchange: String,
}

#[derive(Debug, Default, Serialize)]
pub struct Address
{
	pub street1: Option<String>,
	pub street2: Option<String>,
	pub city: Option<String>,
	pub state: Option<String>,
	pub zip: Option<String>,
	pub country: Option<String>,
}

/**
* Latest reported value of an SEC fact. Null when the dataset has none.
*/
#[derive(Debug, Serialize)]
pub struct Fact
{
	pub value: Decimal,
	pub period_end: NaiveDate,
	pub accession_number: String,
}

#[derive(Debug, Default, Serialize)]
pub struct LatestFacts
{
	/// CommonStockSharesOutstanding, falling back to dei:EntityCommonStockSharesOutstanding
	pub shares_outstanding: Option<Fact>,
	pub assets: Option<Fact>,
	pub liabilities: Option<Fact>,
}

#[derive(Debug, Serialize)]
pub struct Stock
{
	pub asset_id: i32,
	pub cik: String,
	pub name: String,
	pub sector: String,
	pub industry: String,

	/// Primary ticker (first alphabetically) and its exchange; null if the security has no ticker
	pub symbol: Option<String>,
	pub exchange: Option<String>,
	pub tickers: Vec<Ticker>,

	pub sic: Option<String>,
	pub ein: Option<String>,
	pub entity_type: Option<String>,
	pub ipo_date: Option<NaiveDate>,

	pub ceo: Option<String>,
	pub full_time_employees: i32,
	pub website: Option<String>,
	pub phone: Option<String>,
	pub description: Option<String>,

	pub business_address: Address,
	pub mailing_address: Address,

	pub price_on_refresh: Decimal,

	pub latest_facts: LatestFacts,

	#[serde(serialize_with = "crate::util::time::ser_utc")]
	pub updated_at: NaiveDateTime,
}

#[derive(Debug, FromRow, Serialize)]
pub struct StockSummary
{
	pub asset_id: i32,
	pub cik: String,
	pub name: String,
	pub sector: String,
	pub industry: String,
	pub symbol: String,
	pub exchange: String,
}

#[derive(Debug, FromRow)]
struct StockRow
{
	asset_id: i32,
	cik: String,
	name: String,
	sector: String,
	industry: String,
	updated_at: NaiveDateTime,
	sic: Option<String>,
	ein: Option<String>,
	entity_type: Option<String>,
	ipo_date: Option<NaiveDate>,
	ceo: Option<String>,
	full_time_employees: i32,
	website: Option<String>,
	phone: Option<String>,
	description: Option<String>,
	business_street1: Option<String>,
	business_street2: Option<String>,
	business_city: Option<String>,
	business_state: Option<String>,
	business_country: Option<String>,
	business_zip: Option<String>,
	mailing_street1: Option<String>,
	mailing_street2: Option<String>,
	mailing_city: Option<String>,
	mailing_state: Option<String>,
	mailing_country: Option<String>,
	mailing_zip: Option<String>,
	price_on_refresh: Decimal,
}

#[derive(Debug, FromRow)]
struct FactRow
{
	val: Decimal,
	end: NaiveDate,
	accession_number: String,
}


async fn latest_fact(db: &MySqlPool, table: &str, cik: &str) -> Result<Option<Fact>, sqlx::Error>
{
	// Same ordering as the v_security_*_latest views, but filtered by CIK first so it uses the filing index
	let row: Option<FactRow> = sqlx::query_as::<_, FactRow>(
		&format!(
			r#"
				SELECT t.val, t.end, f.accession_number
				FROM {} t
				JOIN filing f ON f.accession_number = t.filing_accession_number
				WHERE f.security_cik = ?
				ORDER BY t.end DESC, f.accession_number DESC
				LIMIT 1
			"#,
			table
		)
	).bind(
		cik
	).fetch_optional(
		db
	).await?;

	Ok(row.map(|r| Fact { value: r.val, period_end: r.end, accession_number: r.accession_number }))
}

pub async fn select_tickers(db: &MySqlPool, cik: &str) -> Result<Vec<Ticker>, sqlx::Error>
{
	sqlx::query_as::<_, Ticker>(
		"SELECT ticker, exchange FROM security_exchange_ticker WHERE security_cik = ? ORDER BY ticker, exchange"
	).bind(
		cik
	).fetch_all(
		db
	).await
}

/**
* Full stock profile by (normalized) CIK. Facts the dataset does not have are null.
*/
pub async fn select_by_cik(db: &MySqlPool, normalized_cik: &str) -> Result<Option<Stock>, sqlx::Error>
{
	let (unpadded, padded) = cik_variants(normalized_cik);

	let row: Option<StockRow> = sqlx::query_as::<_, StockRow>(
		r#"
			SELECT
				a.id AS asset_id, s.cik, a.name, a.sector, a.industry, a.updated_at,
				sp.sic, sp.ein, sp.entity_type, s.ipo_date, s.ceo, s.full_time_employees, sp.website, sp.phone,
				sp.description,
				sp.business_street1, sp.business_street2, sp.business_city, sp.business_state, sp.business_country,
				sp.business_zip,
				sp.mailing_street1, sp.mailing_street2, sp.mailing_city, sp.mailing_state, sp.mailing_country,
				sp.mailing_zip,
				s.price_on_refresh
			FROM security s
			JOIN asset a ON a.id = s.asset_id
			LEFT JOIN security_profile sp ON sp.security_cik = s.cik
			WHERE s.cik IN (?, ?)
			LIMIT 1
		"#
	).bind(
		unpadded
	).bind(
		padded
	).fetch_optional(
		db
	).await?;

	let row: StockRow = match row
	{
		Some(row) => row,
		None => return Ok(None),
	};

	let tickers: Vec<Ticker> = select_tickers(db, &row.cik).await?;

	let shares_outstanding: Option<Fact> = match latest_fact(
		db,
		"filing_common_stock_shares_outstanding",
		&row.cik,
	).await?
	{
		Some(fact) => Some(fact),
		None => latest_fact(db, "filing_entity_common_stock_shares_outstanding", &row.cik).await?,
	};

	let latest_facts = LatestFacts
	{
		shares_outstanding,
		assets: latest_fact(db, "filing_assets", &row.cik).await?,
		liabilities: latest_fact(db, "filing_liabilities", &row.cik).await?,
	};

	Ok(
		Some(
			Stock
			{
				asset_id: row.asset_id,
				cik: row.cik,
				name: row.name,
				sector: row.sector,
				industry: row.industry,
				symbol: tickers.first().map(|t| t.ticker.clone()),
				exchange: tickers.first().map(|t| t.exchange.clone()),
				tickers,
				sic: row.sic,
				ein: row.ein,
				entity_type: row.entity_type,
				ipo_date: row.ipo_date,
				ceo: row.ceo,
				full_time_employees: row.full_time_employees,
				website: row.website,
				phone: row.phone,
				description: row.description,
				business_address: Address
				{
					street1: row.business_street1,
					street2: row.business_street2,
					city: row.business_city,
					state: row.business_state,
					zip: row.business_zip,
					country: row.business_country,
				},
				mailing_address: Address
				{
					street1: row.mailing_street1,
					street2: row.mailing_street2,
					city: row.mailing_city,
					state: row.mailing_state,
					zip: row.mailing_zip,
					country: row.mailing_country,
				},
				price_on_refresh: row.price_on_refresh,
				latest_facts,
				updated_at: row.updated_at,
			}
		)
	)
}

/**
* @returns the stored CIK of the security that owns the ticker
*/
pub async fn cik_by_ticker(db: &MySqlPool, ticker: &str) -> Result<Option<String>, sqlx::Error>
{
	let row: Option<(String,)> = sqlx::query_as(
		"SELECT security_cik FROM security_exchange_ticker WHERE ticker = ? ORDER BY exchange LIMIT 1"
	).bind(
		ticker
	).fetch_optional(
		db
	).await?;

	Ok(row.map(|r| r.0))
}

/**
* Ticker prefix search. Exact match first, then shorter tickers. One row per ticker.
*/
pub async fn search(db: &MySqlPool, ticker_prefix: &str, limit: u32) -> Result<Vec<StockSummary>, sqlx::Error>
{
	sqlx::query_as::<_, StockSummary>(
		r#"
			SELECT a.id AS asset_id, s.cik, a.name, a.sector, a.industry, sxt.ticker AS symbol, sxt.exchange
			FROM security_exchange_ticker sxt
			JOIN security s ON s.cik = sxt.security_cik
			JOIN asset a ON a.id = s.asset_id
			WHERE sxt.ticker LIKE ?
			ORDER BY sxt.ticker = ? DESC, CHAR_LENGTH(sxt.ticker), sxt.ticker
			LIMIT ?
		"#
	).bind(
		format!("{}%", crate::util::sanitize::escape_like(ticker_prefix))
	).bind(
		ticker_prefix
	).bind(
		limit
	).fetch_all(
		db
	).await
}
