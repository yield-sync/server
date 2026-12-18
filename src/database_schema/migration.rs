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
