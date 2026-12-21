// Tabs inside /** */ comments are the house style (see database-security-synchronizer)
#![allow(clippy::tabs_in_doc_comments)]

mod auth;
mod config;
mod database;
mod database_schema;
mod error;
mod external;
mod logger;
mod rate_limit;
mod route;
mod service;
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


	/// Tables this server creates; everything else it gets from the service that owns it, over HTTP
	const OWN_TABLES: [&str; 4] = ["user", "user_recovery", "user_verification", "server_schema_migration"];

	/**
	* Server must work on a database where no other service has run yet, so its SQL (tests aside) only touches its own
	* tables
	*/
	#[test]
	fn sql_only_touches_servers_own_tables()
	{
		let mut directories: Vec<PathBuf> = vec![PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/src"))];
		let mut source: String = String::new();

		while let Some(directory) = directories.pop()
		{
			for entry in std::fs::read_dir(&directory).unwrap()
			{
				let path: PathBuf = entry.unwrap().path();

				if path.is_dir()
				{
					directories.push(path);
				}
				else if path.extension().is_some_and(|extension| extension == "rs")
				{
					let file: String = std::fs::read_to_string(&path).unwrap();

					source.push_str(file.split("#[cfg(test)]").next().unwrap());
				}
			}
		}

		let words: Vec<&str> = source.split_whitespace().collect();

		// "ON DUPLICATE KEY UPDATE column" and "ON UPDATE CURRENT_TIMESTAMP" don't name a table
		for triple in words.windows(3)
		{
			if ["FROM", "JOIN", "INTO", "UPDATE"].contains(&triple[1]) && triple[0] != "KEY" && triple[0] != "ON"
			{
				let table: String = triple[2].trim_start_matches('`').chars().take_while(
					|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '.'
				).collect();

				// A subquery or a value list, not a table
				if table.is_empty()
				{
					continue;
				}

				assert!(
					table.starts_with("information_schema.") || OWN_TABLES.contains(&table.as_str()),
					"server's SQL touches `{}`, which another service owns",
					table,
				);
			}
		}
	}
}
