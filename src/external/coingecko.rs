use serde_json::Value;

use crate::error::ApiError;
use crate::external::{ send_json, str_field };
use crate::state::AppState;


const PROVIDER: &str = "CoinGecko";


#[derive(Debug)]
pub struct Coin
{
	pub id: String,
	pub symbol: String,
	pub name: String,
}


fn request(state: &AppState, path: &str) -> reqwest::RequestBuilder
{
	let url: String = format!("{}{}", state.config.api_coingecko_url, path);

	let request = state.http.get(url).header("accept", "application/json");

	match &state.config.api_coingecko_key
	{
		Some(key) => request.header("x-cg-demo-api-key", key),
		None => request,
	}
}

fn parse_coin(value: &Value) -> Option<Coin>
{
	Some(Coin { id: str_field(value, "id")?, symbol: str_field(value, "symbol")?, name: str_field(value, "name")? })
}


pub async fn search(state: &AppState, query: &str) -> Result<Vec<Coin>, ApiError>
{
	let body: Value = send_json(request(state, "/api/v3/search").query(&[("query", query)]), PROVIDER).await?;

	let coins: Vec<Coin> = body.get("coins").and_then(Value::as_array).map(
		|coins| coins.iter().filter_map(parse_coin).collect()
	).unwrap_or_default();

	Ok(coins)
}

pub async fn coin(state: &AppState, id: &str) -> Result<Coin, ApiError>
{
	let body: Value = send_json(
		request(state, &format!("/api/v3/coins/{}", id)).query(
			&[
				("localization", "false"),
				("tickers", "false"),
				("market_data", "false"),
				("community_data", "false"),
				("developer_data", "false"),
			]
		),
		PROVIDER,
	).await?;

	parse_coin(&body).ok_or_else(|| ApiError::BadGateway(format!("{} coin response missing id/symbol/name", PROVIDER)))
}
