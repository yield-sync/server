use chrono::{ Duration, Utc };

use crate::database::table_cryptocurrency::{ self, DEFAULT_CRYPTOCURRENCY_INDUSTRY };
use crate::database::table_query_cryptocurrency;
use crate::error::ApiError;
use crate::external::coingecko;
use crate::state::AppState;
use crate::log_warn;


/// A search query is re-fetched from CoinGecko at most this often
const QUERY_REFRESH_DAYS: i64 = 7;


/**
* Pull CoinGecko results for a query into the database, at most once per QUERY_REFRESH_DAYS per query.
* @returns whether CoinGecko was called
*/
pub async fn refresh_query(state: &AppState, query: &str) -> Result<bool, ApiError>
{
	// query_cryptocurrency.query is VARCHAR(20)
	let query: String = query.to_lowercase().chars().take(20).collect();

	if let Some(last_updated) = table_query_cryptocurrency::last_updated(&state.db, &query).await?
	{
		if Utc::now().naive_utc() - last_updated < Duration::days(QUERY_REFRESH_DAYS)
		{
			return Ok(false);
		}
	}

	let coins: Vec<coingecko::Coin> = coingecko::search(state, &query).await?;

	for coin in coins
	{
		if table_cryptocurrency::select_by_id(&state.db, &coin.id).await?.is_some()
		{
			continue;
		}

		if let Err(error) = table_cryptocurrency::insert(
			&state.db,
			&coin.id,
			&coin.symbol.chars().take(50).collect::<String>(),
			&coin.name,
			None,
			Some(DEFAULT_CRYPTOCURRENCY_INDUSTRY),
		).await
		{
			log_warn!("Could not store cryptocurrency {}: {}", coin.id, error);
		}
	}

	table_query_cryptocurrency::touch(&state.db, &query).await?;

	Ok(true)
}

/**
* Add a cryptocurrency by CoinGecko id
*/
pub async fn create(state: &AppState, coingecko_id: &str) -> Result<(), ApiError>
{
	if table_cryptocurrency::select_by_id(&state.db, coingecko_id).await?.is_some()
	{
		return Err(ApiError::conflict(format!("Cryptocurrency {} already exists", coingecko_id)));
	}

	let coin: coingecko::Coin = coingecko::coin(state, coingecko_id).await?;

	table_cryptocurrency::insert(
		&state.db,
		&coin.id,
		&coin.symbol.chars().take(50).collect::<String>(),
		&coin.name,
		None,
		Some(DEFAULT_CRYPTOCURRENCY_INDUSTRY),
	).await?;

	Ok(())
}
