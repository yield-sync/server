use std::env;


/**
* Runtime configuration, read once from the environment at startup.
*
* Variable names are the same as the TypeScript server so existing deployments keep working.
*/
#[derive(Debug, Clone)]
pub struct Config
{
	pub port: u16,
	pub production: bool,

	pub database_url: String,

	pub secret_key: String,

	pub api_brevo_key: Option<String>,

	pub app_domain: String,

	/// Serve this directory (with SPA fallback to index.html) for non-API routes, if it exists
	pub frontend_dir: String,

	/// Trust X-Forwarded-For for the client IP (set when running behind a proxy such as Railway)
	pub trust_proxy: bool,

	pub enable_user_creation: bool,

	/// service-portfolio, which handles every /api/portfolio route (e.g. http://service-portfolio.railway.internal:8080)
	pub service_portfolio_url: Option<String>,
	/// Must match service-portfolio's APP__SERVICE_KEY
	pub service_portfolio_key: Option<String>,

	/// service-watchlist, which handles every /api/watchlist route. Until both are set, service-portfolio still does
	pub service_watchlist_url: Option<String>,
	/// Must match service-watchlist's APP__SERVICE_KEY
	pub service_watchlist_key: Option<String>,

	/// service-asset, asked for a stock's asset id and the sectors (e.g. http://service-asset.railway.internal:8080)
	pub service_asset_url: Option<String>,
	/// Must match service-asset's APP__SERVICE_KEY
	pub service_asset_key: Option<String>,

	/// service-candle, asked for a stock's candles (e.g. http://service-candle.railway.internal:8080)
	pub service_candle_url: Option<String>,
	/// Must match service-candle's APP__SERVICE_KEY
	pub service_candle_key: Option<String>,

	/// service-cryptocurrency, which handles /api/cryptocurrency (e.g. http://service-cryptocurrency.railway.internal)
	pub service_cryptocurrency_url: Option<String>,
	/// Must match service-cryptocurrency's APP__SERVICE_KEY
	pub service_cryptocurrency_key: Option<String>,

	/// service-security, asked for stocks, their earnings and stock search (e.g. http://service-security.railway.internal)
	pub service_security_url: Option<String>,
	/// Must match service-security's APP__SERVICE_KEY
	pub service_security_key: Option<String>,
}


fn var(name: &str) -> Option<String>
{
	env::var(name).ok().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

fn var_bool(name: &str) -> bool
{
	var(name).map(|v| v.eq_ignore_ascii_case("true") || v == "1").unwrap_or(false)
}

fn var_parse<T: std::str::FromStr>(name: &str, default: T) -> T
{
	var(name).and_then(|v| v.parse::<T>().ok()).unwrap_or(default)
}


/**
* Build the MySQL URL from APP__DATABASE__URL or the APP__DATABASE__HOST/USER/PASSWORD/PORT parts.
*
* The database-initializer uses a URL without a database path; in that case APP__DATABASE__NAME (default
* yield_sync_v1) is appended.
*/
fn database_url() -> Result<String, String>
{
	let name: String = var("APP__DATABASE__NAME").unwrap_or_else(|| "yield_sync_v1".to_string());

	if let Some(url) = var("APP__DATABASE__URL")
	{
		let scheme_end: usize = url.find("://").map(|i| i + 3).unwrap_or(0);

		let has_database_path: bool = url[scheme_end..].split_once('/').map(
			|(_, path)| !path.split('?').next().unwrap_or("").is_empty()
		).unwrap_or(false);

		if has_database_path
		{
			return Ok(url);
		}

		let (base, query) = match url.split_once('?')
		{
			Some((base, query)) => (base.trim_end_matches('/').to_string(), format!("?{}", query)),
			None => (url.trim_end_matches('/').to_string(), String::new()),
		};

		return Ok(format!("{}/{}{}", base, name, query));
	}

	let host: String = var("APP__DATABASE__HOST").ok_or("Missing APP__DATABASE__URL or APP__DATABASE__HOST")?;
	let user: String = var("APP__DATABASE__USER").ok_or("Missing APP__DATABASE__USER")?;
	let password: String = var("APP__DATABASE__PASSWORD").ok_or("Missing APP__DATABASE__PASSWORD")?;
	let port: String = var("APP__DATABASE__PORT").unwrap_or_else(|| "3306".to_string());

	Ok(format!("mysql://{}:{}@{}:{}/{}", user, password, host, port, name))
}


impl Config
{
	pub fn from_env() -> Result<Self, String>
	{
		let environment: String = var("APP__ENVIRONMENT").or_else(|| var("NODE_ENV")).unwrap_or_default();

		let secret_key: String = var("APP__SECRET_KEY").ok_or("Missing APP__SECRET_KEY")?;

		if secret_key.len() < 32
		{
			crate::log_warn!("APP__SECRET_KEY is shorter than 32 characters; consider a longer random key");
		}

		let service_portfolio_url: Option<String> = var("APP__SERVICE_PORTFOLIO__URL").map(
			|url| url.trim_end_matches('/').to_string()
		);

		let service_portfolio_key: Option<String> = var("APP__SERVICE_PORTFOLIO__KEY");

		if service_portfolio_url.is_none() || service_portfolio_key.is_none()
		{
			crate::log_warn!(
				"APP__SERVICE_PORTFOLIO__URL or APP__SERVICE_PORTFOLIO__KEY is not set; portfolio routes will answer 503"
			);
		}

		let service_watchlist_url: Option<String> = var("APP__SERVICE_WATCHLIST__URL").map(
			|url| url.trim_end_matches('/').to_string()
		);

		let service_watchlist_key: Option<String> = var("APP__SERVICE_WATCHLIST__KEY");

		let service_asset_url: Option<String> = var("APP__SERVICE_ASSET__URL").map(
			|url| url.trim_end_matches('/').to_string()
		);

		let service_asset_key: Option<String> = var("APP__SERVICE_ASSET__KEY");

		let service_candle_url: Option<String> = var("APP__SERVICE_CANDLE__URL").map(
			|url| url.trim_end_matches('/').to_string()
		);

		let service_candle_key: Option<String> = var("APP__SERVICE_CANDLE__KEY");

		if service_asset_url.is_none() || service_asset_key.is_none()
		{
			crate::log_warn!(
				"APP__SERVICE_ASSET__URL or APP__SERVICE_ASSET__KEY is not set; stock candles and sectors will answer 503"
			);
		}

		if service_candle_url.is_none() || service_candle_key.is_none()
		{
			crate::log_warn!(
				"APP__SERVICE_CANDLE__URL or APP__SERVICE_CANDLE__KEY is not set; stock candles will answer 503"
			);
		}

		let service_cryptocurrency_url: Option<String> = var("APP__SERVICE_CRYPTOCURRENCY__URL").map(
			|url| url.trim_end_matches('/').to_string()
		);

		let service_cryptocurrency_key: Option<String> = var("APP__SERVICE_CRYPTOCURRENCY__KEY");

		if service_cryptocurrency_url.is_none() || service_cryptocurrency_key.is_none()
		{
			crate::log_warn!(
				"APP__SERVICE_CRYPTOCURRENCY__URL or APP__SERVICE_CRYPTOCURRENCY__KEY is not set; {}",
				"cryptocurrency routes will answer 503"
			);
		}

		let service_security_url: Option<String> = var("APP__SERVICE_SECURITY__URL").map(
			|url| url.trim_end_matches('/').to_string()
		);

		let service_security_key: Option<String> = var("APP__SERVICE_SECURITY__KEY");

		if service_security_url.is_none() || service_security_key.is_none()
		{
			crate::log_warn!(
				"APP__SERVICE_SECURITY__URL or APP__SERVICE_SECURITY__KEY is not set; stock routes will answer 503"
			);
		}

		Ok(
			Self
			{
				port: var_parse("PORT", 5000),
				production: environment.eq_ignore_ascii_case("production"),

				database_url: database_url()?,

				secret_key,

				api_brevo_key: var("API__BREVO__KEY"),

				app_domain: var("APP__DOMAIN").unwrap_or_else(|| "yieldsync.xyz".to_string()),

				frontend_dir: var("APP__FRONTEND_DIR").unwrap_or_else(|| "frontend/dist".to_string()),

				trust_proxy: var_bool("APP__TRUST_PROXY"),

				enable_user_creation: var_bool("ENABLE_USER_CREATION"),

				service_portfolio_url,
				service_portfolio_key,

				service_watchlist_url,
				service_watchlist_key,

				service_asset_url,
				service_asset_key,

				service_candle_url,
				service_candle_key,

				service_cryptocurrency_url,
				service_cryptocurrency_key,

				service_security_url,
				service_security_key,
			}
		)
	}

	/// The database URL with the password masked, for logs
	pub fn database_url_redacted(&self) -> String
	{
		match self.database_url.split_once('@')
		{
			Some((_, host)) => format!("mysql://***@{}", host),
			None => "mysql://***".to_string(),
		}
	}
}


#[cfg(test)]
mod tests
{
	use super::*;


	#[test]
	fn database_url_appends_name_when_missing()
	{
		env::set_var("APP__DATABASE__URL", "mysql://root:pw@localhost:3306");
		env::remove_var("APP__DATABASE__NAME");

		assert_eq!(database_url().unwrap(), "mysql://root:pw@localhost:3306/yield_sync_v1");

		env::set_var("APP__DATABASE__URL", "mysql://root:pw@localhost:3306/other");

		assert_eq!(database_url().unwrap(), "mysql://root:pw@localhost:3306/other");

		env::set_var("APP__DATABASE__URL", "mysql://root:pw@localhost:3306/?ssl-mode=REQUIRED");

		assert_eq!(database_url().unwrap(), "mysql://root:pw@localhost:3306/yield_sync_v1?ssl-mode=REQUIRED");

		env::remove_var("APP__DATABASE__URL");
	}
}
