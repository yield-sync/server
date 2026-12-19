mod migration;

use sqlx::mysql::{ MySqlConnectOptions, MySqlConnection };
use sqlx::{ ConnectOptions, Connection, MySqlPool };


/**
* Creates the database named in the URL if it doesn't exist yet. Connects through information_schema first, since the
* named database can't be connected to before it exists.
*/
pub async fn create_database(options: &MySqlConnectOptions) -> Result<(), Box<dyn std::error::Error>>
{
	let name: &str = options.get_database().ok_or("Database URL has no database name")?;

	let mut connection: MySqlConnection = options.clone().database("information_schema").connect().await?;

	sqlx::query(&format!("CREATE DATABASE IF NOT EXISTS `{}`", name.replace('`', "``"))).execute(
		&mut connection
	).await?;

	connection.close().await?;

	Ok(())
}

/**
* Creates the user tables (migrations run once each). On a database that already has them, 0001 changes nothing.
*/
pub async fn prepare(db: &MySqlPool) -> Result<(), Box<dyn std::error::Error>>
{
	sqlx::query(
		r#"
			CREATE TABLE IF NOT EXISTS server_schema_migration (
				name VARCHAR(255) NOT NULL PRIMARY KEY,
				applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
			)
		"#
	).execute(
		db
	).await?;

	let applied: Vec<(String,)> = sqlx::query_as("SELECT name FROM server_schema_migration").fetch_all(db).await?;

	for (name, statements) in migration::MIGRATIONS
	{
		if applied.iter().any(|(applied_name,)| applied_name == name)
		{
			continue;
		}

		for statement in statements.iter()
		{
			sqlx::query(statement).execute(db).await.map_err(|e| format!("Migration {} failed: {}", name, e))?;
		}

		sqlx::query("INSERT INTO server_schema_migration (name) VALUES (?)").bind(name).execute(db).await?;
	}

	Ok(())
}


/*
* Needs a scratch database (empty, or one that already has the user tables):
*
*	TEST_DATABASE_URL=mysql://root:password@127.0.0.1:3306/scratch cargo test database_schema -- --ignored
*/
#[cfg(test)]
mod tests
{
	use super::*;


	#[tokio::test]
	#[ignore]
	async fn prepare_creates_user_tables_and_keeps_existing_users()
	{
		let db: MySqlPool = MySqlPool::connect(&std::env::var("TEST_DATABASE_URL").unwrap()).await.unwrap();

		prepare(&db).await.unwrap();

		sqlx::query("DELETE FROM user WHERE email = 'schema-test@example.com'").execute(&db).await.unwrap();

		let user_id: u64 = sqlx::query(
			"INSERT INTO user (email, password) VALUES ('schema-test@example.com', 'x')"
		).execute(
			&db
		).await.unwrap().last_insert_id();

		sqlx::query("INSERT INTO user_verification (user_id, pin) VALUES (?, '123456')").bind(user_id).execute(
			&db
		).await.unwrap();

		prepare(&db).await.unwrap();

		let (users,): (i64,) = sqlx::query_as(
			"SELECT COUNT(*) FROM user WHERE email = 'schema-test@example.com'"
		).fetch_one(
			&db
		).await.unwrap();

		let (pins,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM user_verification WHERE user_id = ?").bind(
			user_id
		).fetch_one(
			&db
		).await.unwrap();

		let (applied,): (i64,) = sqlx::query_as(
			"SELECT COUNT(*) FROM server_schema_migration WHERE name = '0001_initial_tables'"
		).fetch_one(
			&db
		).await.unwrap();

		assert_eq!(users, 1, "running prepare again keeps existing users");
		assert_eq!(pins, 1);
		assert_eq!(applied, 1, "the migration is recorded once");

		sqlx::query("DELETE FROM user WHERE id = ?").bind(user_id).execute(&db).await.unwrap();
	}

	#[tokio::test]
	#[ignore]
	async fn create_database_creates_a_missing_database()
	{
		let name: &str = "server_create_database_test";

		let url: String = std::env::var("TEST_DATABASE_URL").unwrap();

		let options: MySqlConnectOptions = url.parse::<MySqlConnectOptions>().unwrap().database(name);

		let mut connection: MySqlConnection = options.clone().database("information_schema").connect().await.unwrap();

		sqlx::query(&format!("DROP DATABASE IF EXISTS {}", name)).execute(&mut connection).await.unwrap();

		create_database(&options).await.unwrap();

		// Running it again on a database that exists changes nothing
		create_database(&options).await.unwrap();

		let (count,): (i64,) = sqlx::query_as(
			"SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name = ?"
		).bind(
			name
		).fetch_one(
			&mut connection
		).await.unwrap();

		sqlx::query(&format!("DROP DATABASE {}", name)).execute(&mut connection).await.unwrap();

		assert_eq!(count, 1);
	}
}
