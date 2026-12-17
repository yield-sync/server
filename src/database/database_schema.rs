use sqlx::MySqlPool;


static M0001_INITIAL_TABLES: &[&str] = &[
	r#"
		CREATE TABLE IF NOT EXISTS user (
			id INT AUTO_INCREMENT PRIMARY KEY,

			admin TINYINT(1) NOT NULL DEFAULT 0,
			verified TINYINT(1) NOT NULL DEFAULT 0,

			email VARCHAR(255) NOT NULL UNIQUE,
			password VARCHAR(255) NOT NULL,

			created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
		);
	"#,
	r#"
		CREATE TABLE IF NOT EXISTS user_recovery (
			user_id INT NOT NULL UNIQUE,
			FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE,

			pin CHAR(6) NOT NULL CHECK (CHAR_LENGTH(pin) = 6),
			attempts TINYINT UNSIGNED NOT NULL DEFAULT 0 CHECK (attempts <= 3),
			created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
		);
	"#,
	r#"
		CREATE TABLE IF NOT EXISTS user_verification (
			user_id INT NOT NULL UNIQUE,
			FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE,

			pin CHAR(6) NOT NULL CHECK (CHAR_LENGTH(pin) = 6),

			attempts TINYINT UNSIGNED NOT NULL DEFAULT 0 CHECK (attempts <= 3),

			created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
		);
	"#,
];

/**
* Numbered migrations for the tables server owns. Each runs once and is recorded in server_schema_migration. Never edit
* one that has been deployed; add a new one instead.
*/
pub static MIGRATIONS: &[(&str, &[&str])] = &[
	("0001_initial_tables", M0001_INITIAL_TABLES),
];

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

	for (name, statements) in MIGRATIONS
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
}
