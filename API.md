# Yield Sync API

Base path: `/api`. Request and response bodies are JSON with `snake_case` keys.

## Conventions

- **Bodies are plain JSON.** The old `{ "load": { ... } }` wrapper is gone.
- **Errors** always look like `{ "error": "message" }` with a meaningful status:

  | Status | Meaning |
  |---|---|
  | 400 | Invalid input (bad JSON, out-of-range value, unknown sector, a database trigger rejected it) |
  | 401 | Missing or invalid token, bad credentials |
  | 403 | Not allowed (not admin, unverified past the 5-day grace period, portfolio or position limit, blacklisted symbol) |
  | 404 | Not found, or a portfolio you do not own |
  | 409 | Already exists |
  | 429 | Rate limited (`Retry-After` header is set) |
  | 502 | An external data provider failed |
  | 503 | Feature disabled or provider not configured |
  | 500 | Internal error (details are logged, never returned) |

- **Numbers are numbers.** DECIMAL columns come back as JSON numbers, not strings.
- **Times** are UTC RFC 3339 (`2025-11-24T16:00:00Z`). Dates are `YYYY-MM-DD`.
- **Auth:** `Authorization: Bearer <token>`. Tokens issued by the TypeScript server keep working until they expire.
  Admin and verified status are read from the database on every request, not from the token.
- **Deletes** return `204 No Content`.
- **CIKs** are accepted padded (`0000320193`) or unpadded (`320193`) and returned in the stored (SEC, unpadded) form.
- **Tickers** use the SEC form (`BRK-B`). `BRK.B` is accepted.

Rate limits per IP: 500 requests / 15 minutes overall; 5 / 2 hours on the two email-sending routes.

## Status

`GET /api` → `{ "name", "version", "timestamp", "user_creation_enabled" }`. `user_creation_enabled` mirrors
`ENABLE_USER_CREATION`, so clients can hide sign-up when it is off.

`GET /api/sector` → `["Basic Materials", "Cash", ...]` (from service-asset; 503 if it's down)

## User

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| POST | `/user/register` | — | `{ email, password }` | 201. 503 when `ENABLE_USER_CREATION` is off |
| POST | `/user/login` | — | `{ email, password }` | `{ token, user }` |
| GET | `/user` | user | — | `{ id, email, admin, verified, created }` |
| PUT | `/user/password` | user | `{ password, password_new }` | 200 |
| POST | `/user/verification/send` | user (unverified ok) | — | 202, emails a pin. 409 if already verified |
| POST | `/user/verification/verify` | user (unverified ok) | `{ pin }` | 200 |
| POST | `/user/password-recovery/send` | — | `{ email }` | 202 (same answer whether or not the email exists) |
| POST | `/user/password-recovery/recover` | — | `{ email, pin, password_new }` | 200 |

Passwords: ASCII, longer than 8 characters, with a special character. Pins: 6 letters or digits, case-insensitive,
3 attempts. Verification pins expire after 24 hours, recovery pins after 30 minutes.

## Portfolio

All routes need a user token. Other users' portfolios answer 404. service-portfolio handles these; the server checks
the token and forwards the request. If service-portfolio is down, they answer 503.

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/portfolio` | — | `[portfolio]` |
| POST | `/portfolio` | `{ name }` | 201 `portfolio` (max 5 per user) |
| GET | `/portfolio/:id` | — | detail, see below |
| PUT | `/portfolio/:id` | `{ name }` | `portfolio` |
| DELETE | `/portfolio/:id` | — | 204 |
| POST | `/portfolio/:id/position` | `{ asset_id \| cik \| coingecko_id, percent_allocation, balance, sector_override? }` | 201 `{ id, asset_id }` (max 150) |
| PUT | `/portfolio/:id/position/:position_id` | any of `{ percent_allocation, balance, sector_override }` | 200. `sector_override: null` clears it |
| DELETE | `/portfolio/:id/position/:position_id` | — | 204 |
| GET | `/portfolio/:id/sector-allocation` | — | `[{ sector, percent_allocation }]` |
| PUT | `/portfolio/:id/sector-allocation/:sector` | `{ percent_allocation }` | Creates or updates the target. Targets may not total more than 100 |
| DELETE | `/portfolio/:id/sector-allocation/:sector` | — | 204 |

`percent_allocation` is 0–100 (2 decimals). The database rejects positions that would take a portfolio over 100%.

`GET /portfolio/:id`:

```json
{
  "portfolio": { "id": 1, "user_id": 1, "name": "Main", "created": "..." },
  "positions": [
    {
      "id": 1, "asset_id": 1, "type": "security", "name": "Apple Inc.", "symbol": "AAPL", "exchange": "Nasdaq",
      "cik": "320193", "coingecko_id": null, "price": 230.5, "balance": 10, "percent_allocation": 30,
      "sector": "Technology", "industry": "Consumer Electronics", "sector_override": null,
      "effective_sector": "Technology", "created": "..."
    }
  ],
  "total_percent_allocation": 60,
  "sectors": [{ "sector": "Technology", "actual_percent": 30, "target_percent": 40 }]
}
```

`sectors` lists every sector that has positions or a target. `actual_percent` uses `sector_override` when set.

## Stock

All routes need a user token.

| Method | Path | Response |
|---|---|---|
| GET | `/stock/search?q=AAP&limit=25` | `[{ asset_id, cik, name, sector, industry, symbol, exchange }]`. Prefix match on ticker, exact match first, one row per ticker |
| GET | `/stock/:cik` | `{ stock, earnings }`. Search and lookups are served by service-security (503 if it's down) |
| GET | `/stock/symbol/:symbol` | Same as above, by ticker |
| GET | `/stock/:cik/candles?timeframe=1&limit=600` | `{ asset_id, timeframe, candles: [{ open, close, high, low, volume, start, end, unix_ms_start, unix_ms_end }] }`, oldest first. Timeframes: 1, 3, 5, 15, 60, 1440. Served by service-candle (503 if it or service-asset is down) |

`stock`:

```json
{
  "asset_id": 1, "cik": "320193", "name": "Apple Inc.", "sector": "Technology", "industry": "Consumer Electronics",
  "symbol": "AAPL", "exchange": "Nasdaq", "tickers": [{ "ticker": "AAPL", "exchange": "Nasdaq" }],
  "sic": "3571", "ein": null, "entity_type": "operating", "ipo_date": "1980-12-12",
  "ceo": "Tim Cook", "full_time_employees": 164000, "website": "apple.com", "phone": "408-996-1010",
  "description": "...",
  "business_address": { "street1": "...", "street2": null, "city": "Cupertino", "state": "CA", "zip": "95014", "country": "US" },
  "mailing_address": { "...": "..." },
  "price_on_refresh": 230.5,
  "latest_facts": {
    "shares_outstanding": { "value": 14840390000, "period_end": "2025-07-18", "accession_number": "..." },
    "assets": null,
    "liabilities": null
  },
  "updated_at": "..."
}
```

`symbol` / `exchange` are the first ticker alphabetically; `null` when the security has none. `latest_facts` entries are
`null` when no filing reports them. `shares_outstanding` uses CommonStockSharesOutstanding and falls back to
dei:EntityCommonStockSharesOutstanding.

`earnings` (newest first, up to 8): `[{ report_date, eps_estimated, eps_actual, revenue_estimated, revenue_actual, accession_number }]`.
Estimates are third-party; actuals come from SEC filings. Rows are merged by report date, and a row is kept when
only one side exists.

## Cryptocurrency

| Method | Path | Auth | Response |
|---|---|---|---|
| GET | `/cryptocurrency/search?q=eth&limit=25` | — | `[crypto]` from the database |
| POST | `/cryptocurrency/search` `{ query }` | user | `{ external_request_made, cryptocurrencies }`. Pulls CoinGecko results in first, at most weekly per query |
| GET | `/cryptocurrency/:id` | — | `crypto` |
| GET | `/cryptocurrency/:id/candles?timeframe=1&limit=600` | user | Same shape as stock candles. Crypto volume can be fractional |
| POST | `/cryptocurrency` `{ id }` | user | 201 `crypto` (by CoinGecko id) |
| DELETE | `/cryptocurrency/:id` | admin | 204. Also removes positions holding it |

`crypto`: `{ asset_id, id, symbol, name, sector, industry, updated_at }`, where `id` is the CoinGecko id. Every
cryptocurrency route is served by service-cryptocurrency (503 if it's down).

## Migrating from the TypeScript server

| Old | New |
|---|---|
| any body `{ "load": {...} }` | plain body |
| `POST /api/user/create` | `POST /api/user/register` |
| `POST /api/user/password-update` `{ password, passwordNew }` | `PUT /api/user/password` `{ password, password_new }` |
| `GET /api/user/verification/send-verification` | `POST /api/user/verification/send` |
| `GET /api/user/password-recovery/send-email/:email` | `POST /api/user/password-recovery/send` `{ email }` |
| `POST /api/user/password-recovery/recover/:email` `{ pin, passwordNew }` | `POST /api/user/password-recovery/recover` `{ email, pin, password_new }` |
| `POST /api/portfolio/create` | `POST /api/portfolio` |
| `POST /api/portfolio/update` `{ id, name }` | `PUT /api/portfolio/:id` `{ name }` |
| `DELETE /api/portfolio/delete/:id` | `DELETE /api/portfolio/:id` |
| `GET /api/portfolio/:id` → `portfolioAssets`, `sectorAllocations` | `positions`, `sectors` (actual + target together) |
| `POST /api/portfolio-asset/create` `{ portfolio_id, stock_cik \| cryptocurrency_id }` | `POST /api/portfolio/:id/position` `{ cik \| coingecko_id \| asset_id }` |
| `PUT /api/portfolio-asset/update/:id` | `PUT /api/portfolio/:id/position/:position_id` |
| `DELETE /api/portfolio-asset/:id` | `DELETE /api/portfolio/:id/position/:position_id` |
| `GET /api/portfolio-allocation-sector/:portfolio_id` | `GET /api/portfolio/:id/sector-allocation` |
| `POST /api/portfolio-allocation-sector/create`, `PUT .../update/:portfolio_id` | `PUT /api/portfolio/:id/sector-allocation/:sector` |
| `GET /api/stock/read/:cik` → `{ stock, stockEarnings, refreshed, dBStockWithExSymbolFound }` | `GET /api/stock/:cik` → `{ stock, earnings }` |
| `GET /api/stock/search/:query` → `{ stocks }` | `GET /api/stock/search?q=` → array |
| `POST /api/stock/create-by-symbol` | Removed. Stocks are added by database-security-synchronizer |
| `GET /api/stock-candle-<n>m/read/:symbol` (newest first) | `GET /api/stock/:cik/candles?timeframe=<n>` (oldest first). Written by candle-generator |
| `GET /api/cryptocurrency/read/:id` → `{ cryptocurrency, ... }` | `GET /api/cryptocurrency/:id` → crypto |
| `GET /api/cryptocurrency/search/:query` → `{ cryptocurrencies }` | `GET /api/cryptocurrency/search?q=` → array |
| `POST /api/cryptocurrency/create` (no auth) | `POST /api/cryptocurrency` (user) |
| `POST /api/cryptocurrency/search` → `externalRequestMade` | `external_request_made` |

Removed fields: `is_etf`, `weighted_shares_outstanding` (not in the v1 schema), `dBStockWithExSymbolFound`, `refreshed`.
Stock address fields moved from `address/city/state/zip/country` to `business_address` / `mailing_address`.
