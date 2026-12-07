use std::sync::Arc;
use std::time::Duration;

use sqlx::MySqlPool;

use crate::config::Config;
use crate::rate_limit::RateLimiter;


/**
* Shared by every request handler and background worker. Every field is cheap to clone.
*/
#[derive(Clone)]
pub struct AppState
{
	pub db: MySqlPool,
	pub config: Arc<Config>,
	pub http: reqwest::Client,
	pub global_limiter: Arc<RateLimiter>,
	pub email_limiter: Arc<RateLimiter>,
}


impl AppState
{
	pub fn new(db: MySqlPool, config: Config) -> Result<Self, reqwest::Error>
	{
		let http: reqwest::Client = reqwest::Client::builder().timeout(Duration::from_secs(20)).user_agent(
			concat!("yield-sync-server/", env!("CARGO_PKG_VERSION"))
		).build()?;

		Ok(
			Self
			{
				db,
				config: Arc::new(config),
				http,
				// Same limits as the TypeScript server
				global_limiter: Arc::new(RateLimiter::new(500, Duration::from_secs(15 * 60))),
				email_limiter: Arc::new(RateLimiter::new(5, Duration::from_secs(2 * 60 * 60))),
			}
		)
	}
}
