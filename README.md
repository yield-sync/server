# Yield Sync Server

Rust API server for Yield Sync (axum + sqlx on MySQL). It replaces the TypeScript server and works on the
`yield_sync_v1` schema.

## Who owns which tables

Every Yield Sync service shares one MySQL 8 database (`yield_sync_v1`). Each service creates and changes only its own
tables, listed here. It can read the others, but never changes them.

| Service | Owns |
|---|---|
| server | `user`, `user_recovery`, `user_verification` |
| service-asset | `asset`, `sector`, `industry` |
| service-security | `security`, `security_profile`, `security_exchange_ticker`, `security_estimated_earnings_and_revenue`, `filing`, the `filing_*` tables, `sec_filing_info`, `sec_submission_file_hash`, and the `v_asset_security`, `v_security_*` and `v_stock` views |
| service-cryptocurrency | `cryptocurrency`, `cryptocurrency_platform`, `query_cryptocurrency` |
| service-portfolio | `portfolio`, `portfolio_allocation_sector`, `position` and its triggers, `watchlist`, `watchlist_asset` |
| service-candle | `asset_candle` and the `v_candle_*` views |

The code that actually creates each service's tables is its migrations file.

- **This server** creates its own `user`, `user_recovery` and `user_verification` tables on start (migrations in
  `src/database_schema/migration.rs`, recorded in `server_schema_migration`). It never reads or writes any other
  table: it asks the service that owns the data over HTTP. A unit test fails if its SQL touches another service's
  table.
- **service-security** fills securities, tickers and filings from the SEC.
- **service-candle** stores Massive minute candles and builds the 3m/5m/15m/60m/daily rollups, only
  for securities already in the database.
- **This server** handles users and checks logins, then asks the other services for everything else. It runs no
  background jobs, calls no market-data providers and never creates securities or candles.
- **Stocks** (`/api/stock/:cik`, `/api/stock/symbol/:symbol`, `/api/stock/search`): service-security answers
  (`GET /security/:cik`, `/security/ticker/:ticker`, `/security/search`), and the server returns its answer.
- **Cryptocurrencies** (`/api/cryptocurrency/...`): service-cryptocurrency handles them, CoinGecko lookups included.
- **Sectors** (`/api/sector`): service-asset answers (`GET /sector`).
- **Industries** (`/api/industry`): service-asset answers (`GET /industry`).
- If a service is down or not configured (`APP__SERVICE_<NAME>__URL` / `__KEY`), its routes answer 503. Its 400, 404
  and 409 answers pass through with its message.
- **Candles** (`/api/stock/:cik/candles`): the server asks service-asset (`GET /asset/security/:cik`) for the stock's
  asset id, then service-candle (`GET /candles/:asset_id`) for its candles, and returns service-candle's answer. It
  never reads `asset_candle`. If either service is down or not configured (`APP__SERVICE_ASSET__URL`/`__KEY`,
  `APP__SERVICE_CANDLE__URL`/`__KEY`), the route answers 503.
- **Cryptocurrency candles** (`/api/cryptocurrency/:id/candles`): the same, with `GET /asset/cryptocurrency/:id`.
- **service-portfolio** handles every `/api/portfolio/...` route and **service-watchlist** every `/api/watchlist/...`
  route (`APP__SERVICE_WATCHLIST__URL` / `__KEY`; until both are set, watchlists still go to service-portfolio). The
  server checks the user's login, then forwards the request there unchanged and returns its answer. If service-portfolio is down or not configured
  (`APP__SERVICE_PORTFOLIO__URL`, `APP__SERVICE_PORTFOLIO__KEY`), those routes answer 503.

See [API.md](API.md) for the endpoints and the migration table from the TypeScript routes.

## Run

```shell
cp .env.example .env    # then fill it in
cargo run --release
```

At startup the server creates the database (e.g. `yield_sync_v1`) if it doesn't exist yet, so the MySQL user needs
`CREATE` permission on it, then creates its own tables. It needs no other service's tables, so it starts first, on an
empty database.

## Deploy order

server → service-asset → service-security → service-cryptocurrency → service-candle → service-portfolio

Each service creates its own tables on start, then checks only for tables from services earlier in this order. server
checks for nothing. So on an empty database, starting them in this order just works.

Docker:

```shell
docker build -t yield-sync-server .
docker run --env-file .env -p 8080:8080 yield-sync-server
```

## Tests

```shell
cargo test                                   # unit tests
```

The database tests (creating the database and the server's tables) need a scratch database:

```shell
TEST_DATABASE_URL=mysql://root:password@127.0.0.1:3306/scratch cargo test -- --ignored --test-threads=1
```

The end-to-end smoke test drives the whole API through every service. Start all six on an empty `yield_sync_v1` in
deploy order (the server with `ENABLE_USER_CREATION=true` and every `APP__SERVICE_*__URL` / `__KEY` set), load the
test data, then run it:

```shell
mysql yield_sync_v1 < tests/integration/seed.sql
BASE_URL=http://127.0.0.1:8080 python3 tests/integration/smoke_test.py
```

It modifies data, so reload `seed.sql` before each run.
