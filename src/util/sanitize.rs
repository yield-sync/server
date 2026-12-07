use rand::distributions::Uniform;
use rand::Rng;


/**
* Normalize a ticker to the SEC format stored in security_exchange_ticker: uppercase, share-class separator "-"
* (Massive sends "BRK.B", SEC stores "BRK-B"). Only A-Z, 0-9 and "-" are kept, max 10 characters.
*/
pub fn normalize_ticker(input: &str) -> String
{
	input.trim().to_uppercase().chars().map(|c| if c == '.' || c == '/' { '-' } else { c }).filter(
		|c| c.is_ascii_alphanumeric() || *c == '-'
	).take(10).collect()
}

/**
* Free-text search query: alphanumerics, ".", "-" and spaces, max `max_len` characters
*/
pub fn sanitize_query(input: &str, max_len: usize) -> String
{
	input.trim().chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == ' ').take(
		max_len
	).collect::<String>().trim().to_string()
}

/**
* CoinGecko ids are lowercase alphanumerics and dashes (e.g. "wrapped-bitcoin")
*/
pub fn sanitize_coingecko_id(input: &str) -> Option<String>
{
	let id: String = input.trim().to_lowercase();

	if id.is_empty() || id.len() > 255 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
	{
		return None;
	}

	Some(id)
}

/**
* Escape LIKE wildcards so user input is matched literally
*/
pub fn escape_like(input: &str) -> String
{
	input.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_")
}


/**
* Trim + lowercase an email and do a structural check (local@domain.tld)
*/
pub fn sanitize_email(input: &str) -> Option<String>
{
	let email: String = input.trim().to_lowercase();

	if email.len() > 255 || email.chars().any(|c| c.is_whitespace() || c == '<' || c == '>' || c == '"')
	{
		return None;
	}

	let (local, domain) = email.split_once('@')?;

	if local.is_empty() || domain.contains('@') || domain.starts_with('.') || domain.ends_with('.')
	{
		return None;
	}

	let tld: &str = domain.rsplit('.').next()?;

	if !domain.contains('.') || tld.len() < 2 || !tld.chars().all(|c| c.is_ascii_alphabetic())
	{
		return None;
	}

	Some(email)
}

/**
* Same rule as the TypeScript server: ASCII, 9-499 characters, at least one special character
*/
pub fn is_valid_password(password: &str) -> bool
{
	let special: &str = "`!@#$%^&*()_-+=[]{};':\"\\|,.<>/?~ ";

	password.is_ascii() && password.len() > 8 && password.len() < 500 && password.chars().any(|c| special.contains(c))
}

/**
* Uppercase alphanumeric, exactly 6 characters
*/
pub fn sanitize_pin(input: &str) -> Option<String>
{
	let pin: String = input.trim().to_uppercase();

	if pin.len() != 6 || !pin.chars().all(|c| c.is_ascii_alphanumeric())
	{
		return None;
	}

	Some(pin)
}

/**
* Random 6-character pin from a cryptographically secure RNG
*/
pub fn generate_pin() -> String
{
	const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

	let distribution = Uniform::from(0..ALPHABET.len());

	rand::thread_rng().sample_iter(distribution).take(6).map(|i| ALPHABET[i] as char).collect()
}


#[cfg(test)]
mod tests
{
	use super::*;


	#[test]
	fn tickers()
	{
		assert_eq!(normalize_ticker("brk.b"), "BRK-B");
		assert_eq!(normalize_ticker(" AAPL "), "AAPL");
		assert_eq!(normalize_ticker("A%B_C"), "ABC");
		assert_eq!(normalize_ticker("ABCDEFGHIJKLMNOP"), "ABCDEFGHIJ");
	}

	#[test]
	fn emails()
	{
		assert_eq!(sanitize_email(" A@B.co ").as_deref(), Some("a@b.co"));
		assert!(sanitize_email("a@b").is_none());
		assert!(sanitize_email("a@@b.co").is_none());
		assert!(sanitize_email("a b@c.co").is_none());
		assert!(sanitize_email("@c.co").is_none());
		assert!(sanitize_email("a@c.c0").is_none());
	}

	#[test]
	fn passwords()
	{
		assert!(is_valid_password("longpassword!"));
		assert!(!is_valid_password("short!"));
		assert!(!is_valid_password("nospecialchars"));
		assert!(!is_valid_password("ünicode-password!"));
	}

	#[test]
	fn pins()
	{
		assert_eq!(sanitize_pin(" abc123 ").as_deref(), Some("ABC123"));
		assert!(sanitize_pin("abc12").is_none());
		assert!(sanitize_pin("abc12!").is_none());

		let pin: String = generate_pin();

		assert_eq!(pin.len(), 6);
		assert!(sanitize_pin(&pin).is_some());
	}

	#[test]
	fn like_escape()
	{
		assert_eq!(escape_like("A_B%"), "A\\_B\\%");
	}
}
