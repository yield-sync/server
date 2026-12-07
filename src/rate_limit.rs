use std::collections::HashMap;
use std::net::{ IpAddr, SocketAddr };
use std::sync::Mutex;
use std::time::{ Duration, Instant };

use axum::extract::{ ConnectInfo, Request, State };
use axum::http::HeaderMap;
use axum::middleware::Next;
use axum::response::{ IntoResponse, Response };

use crate::error::ApiError;
use crate::state::AppState;


/**
* Fixed-window, per-IP, in-memory rate limiter.
*
* @dev In-memory means limits are per server instance and reset on restart, which matches express-rate-limit's
* default memory store that the TypeScript server used.
*/
pub struct RateLimiter
{
	max: u32,
	window: Duration,
	hits: Mutex<HashMap<IpAddr, (Instant, u32)>>,
}


impl RateLimiter
{
	const CLEANUP_THRESHOLD: usize = 10_000;


	pub fn new(max: u32, window: Duration) -> Self
	{
		Self { max, window, hits: Mutex::new(HashMap::new()) }
	}

	/**
	* Count a hit for `ip`.
	* @returns Err(seconds until the window resets) when the limit is exceeded
	*/
	pub fn check(&self, ip: IpAddr) -> Result<(), u64>
	{
		let now: Instant = Instant::now();

		let mut hits = self.hits.lock().unwrap_or_else(|poisoned| poisoned.into_inner());

		if hits.len() > Self::CLEANUP_THRESHOLD
		{
			let window: Duration = self.window;

			hits.retain(|_, (start, _)| now.duration_since(*start) < window);
		}

		let entry = hits.entry(ip).or_insert((now, 0));

		if now.duration_since(entry.0) >= self.window
		{
			*entry = (now, 0);
		}

		if entry.1 >= self.max
		{
			return Err(self.window.saturating_sub(now.duration_since(entry.0)).as_secs().max(1));
		}

		entry.1 += 1;

		Ok(())
	}
}


/**
* Client IP. Behind a proxy (APP__TRUST_PROXY=true) the right-most X-Forwarded-For entry is used: it is the one the
* proxy appended, whereas entries to its left can be set by the client.
*/
pub fn client_ip(headers: &HeaderMap, peer: Option<SocketAddr>, trust_proxy: bool) -> Option<IpAddr>
{
	if trust_proxy
	{
		let forwarded: Option<IpAddr> = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()).and_then(
			|v| v.rsplit(',').next()
		).and_then(
			|v| v.trim().parse::<IpAddr>().ok()
		);

		if forwarded.is_some()
		{
			return forwarded;
		}
	}

	// The listener is dual-stack, so IPv4 peers arrive as ::ffff:a.b.c.d; keep them as plain IPv4
	peer.map(|p| p.ip().to_canonical())
}

fn too_many(retry_after: u64) -> Response
{
	let mut response: Response = ApiError::TooManyRequests(
		format!("Too many requests, please try again in {} seconds", retry_after)
	).into_response();

	if let Ok(value) = retry_after.to_string().parse()
	{
		response.headers_mut().insert("retry-after", value);
	}

	response
}

async fn limit(limiter: &RateLimiter, state: &AppState, request: Request, next: Next) -> Response
{
	let peer: Option<SocketAddr> = request.extensions().get::<ConnectInfo<SocketAddr>>().map(|c| c.0);

	if let Some(ip) = client_ip(request.headers(), peer, state.config.trust_proxy)
	{
		if let Err(retry_after) = limiter.check(ip)
		{
			return too_many(retry_after);
		}
	}

	next.run(request).await
}

pub async fn global(State(state): State<AppState>, request: Request, next: Next) -> Response
{
	limit(&state.global_limiter, &state, request, next).await
}

/// Stricter limit for routes that send emails
pub async fn email(State(state): State<AppState>, request: Request, next: Next) -> Response
{
	limit(&state.email_limiter, &state, request, next).await
}


#[cfg(test)]
mod tests
{
	use super::*;


	#[test]
	fn limits_per_ip()
	{
		let limiter = RateLimiter::new(2, Duration::from_secs(60));
		let a: IpAddr = "1.1.1.1".parse().unwrap();
		let b: IpAddr = "2.2.2.2".parse().unwrap();

		assert!(limiter.check(a).is_ok());
		assert!(limiter.check(a).is_ok());
		assert!(limiter.check(a).is_err());
		assert!(limiter.check(b).is_ok());
	}

	#[test]
	fn forwarded_for_uses_right_most()
	{
		let mut headers = HeaderMap::new();

		headers.insert("x-forwarded-for", "6.6.6.6, 9.9.9.9".parse().unwrap());

		let peer: Option<SocketAddr> = Some("10.0.0.1:1234".parse().unwrap());

		assert_eq!(client_ip(&headers, peer, true), Some("9.9.9.9".parse().unwrap()));
		assert_eq!(client_ip(&headers, peer, false), Some("10.0.0.1".parse().unwrap()));
	}
}
