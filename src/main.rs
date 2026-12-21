// Tabs inside /** */ comments are the house style (see database-security-synchronizer)
#![allow(clippy::tabs_in_doc_comments)]

mod auth;
mod config;
mod database;
mod database_schema;
mod error;
mod external;
mod handler;
mod logger;
mod rate_limit;
mod route;
mod state;
mod util;

use std::error::Error;
use std::net::{ Ipv6Addr, SocketAddr };
use std::str::FromStr;
use std::time::Duration;

use dotenvy::dotenv;
use sqlx::mysql::{ MySqlConnectOptions, MySqlPoolOptions };
use sqlx::MySqlPool;
use tokio::net::TcpListener;
use tokio::signal::unix::{ signal, SignalKind };

use crate::config::Config;
use crate::state::AppState;

type AppResult<T> = Result<T, Box<dyn Error>>;


/// Tables other services own that this server reads. Missing tables mean those services haven't run yet, or the URL
/// points at the old yield_sync (v0) database.
const REQUIRED_TABLES: [&str; 4] = [
	"asset",
	"cryptocurrency",
	"security",
	"security_exchange_ticker",
];


async fn connect(config: &Config) -> AppResult<MySqlPool>
{
	// Session time zone UTC: DATETIME values are read and written as UTC, and FROM_UNIXTIME() is UTC
	let options: MySqlConnectOptions = MySqlConnectOptions::from_str(&config.database_url)?.timezone(
		Some("+00:00".to_string())
	);

	log_info!("Connecting to {}", config.database_url_redacted());

	database_schema::create_database(&options).await?;

	let pool: MySqlPool = MySqlPoolOptions::new().max_connections(10).acquire_timeout(
		Duration::from_secs(10)
	).connect_with(
		options
	).await?;

	database_schema::prepare(&pool).await?;

	let found: Vec<(String,)> = sqlx::query_as(
		"SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()"
	).fetch_all(
		&pool
	).await?;

	let found: Vec<String> = found.into_iter().map(|r| r.0.to_lowercase()).collect();

	let missing: Vec<&str> = REQUIRED_TABLES.iter().copied().filter(|t| !found.iter().any(|f| f == t)).collect();

	if !missing.is_empty()
	{
		return Err(format!("Database is missing tables {:?}. yield_sync_v1.", missing).into());
	}

	log_info!("🟢 Connected to MySQL");

	Ok(pool)
}

async fn shutdown_signal()
{
	let mut sigterm = match signal(SignalKind::terminate())
	{
		Ok(sigterm) => sigterm,
		Err(error) =>
		{
			log_error!("Could not listen for SIGTERM: {}", error);

			let _ = tokio::signal::ctrl_c().await;

			return;
		}
	};

	tokio::select!
	{
		_ = tokio::signal::ctrl_c() => log_info!("Received Ctrl+C, shutting down"),
		_ = sigterm.recv() => log_info!("Received SIGTERM, shutting down"),
	}
}


#[tokio::main]
async fn main() -> AppResult<()>
{
	dotenv().ok();

	let config: Config = Config::from_env()?;

	let pool: MySqlPool = connect(&config).await?;

	let state: AppState = AppState::new(pool.clone(), config)?;

	// `::` is dual-stack on Linux: Railway's private network (*.railway.internal) can be IPv6-only, while public traffic
	// arrives over IPv4
	let address: SocketAddr = SocketAddr::from((Ipv6Addr::UNSPECIFIED, state.config.port));

	let listener: TcpListener = TcpListener::bind(address).await?;

	log_info!("🟢 [yield-sync] Server running on port {}", state.config.port);

	axum::serve(
		listener,
		route::router(state).into_make_service_with_connect_info::<SocketAddr>(),
	).with_graceful_shutdown(
		shutdown_signal()
	).await?;

	pool.close().await;

	Ok(())
}


#[cfg(test)]
mod tests
{
	use std::path::PathBuf;

	use super::REQUIRED_TABLES;


	/// Server must never wait on a table its own code doesn't use
	#[test]
	fn required_tables_are_queried_by_server()
	{
		let mut source: String = String::new();
		let mut directories: Vec<PathBuf> = vec![PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/src"))];

		while let Some(directory) = directories.pop()
		{
			for entry in std::fs::read_dir(&directory).unwrap()
			{
				let path: PathBuf = entry.unwrap().path();
				let name: String = path.file_name().unwrap().to_string_lossy().to_string();

				if path.is_dir()
				{
					directories.push(path);
				}
				else if name.ends_with(".rs") && name != "main.rs" && !name.ends_with("_tests.rs")
				{
					source.push_str(&std::fs::read_to_string(&path).unwrap());
				}
			}
		}

		let words: Vec<&str> = source.split_whitespace().collect();

		for table in REQUIRED_TABLES
		{
			let queried: bool = words.windows(2).any(
				|pair| (pair[0] == "FROM" || pair[0] == "JOIN") && pair[1].trim_matches(['`', ',', ';', '"']) == table
			);

			assert!(queried, "server requires table `{}` but never queries it", table);
		}
	}
}
