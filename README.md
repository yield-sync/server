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
| service-cryptocurrency | `cryptocurrency`, `cryptocurrency_platform`, `query_cryptocurrency`, the `v_asset_cryptocurrency` view and the `create_cryptocurrency` procedure |
| service-portfolio | `portfolio`, `portfolio_allocation_sector`, `position`, its triggers and the `v_position_detail` view |
| service-candle | `asset_candle` and the `v_candle_*` views |

The code that actually creates each service's tables is its migrations file.

- **This server** creates its own `user`, `user_recovery` and `user_verification` tables on start (migrations in
  `src/database_schema/migration.rs`, recorded in `server_schema_migration`). It never creates other services' tables.
- **service-security** fills securities, tickers and filings from the SEC.
- **service-candle** stores Massive minute candles and builds the 3m/5m/15m/60m/daily rollups, only
  for securities already in the database.
- **This server** handles users and serves the data the other services write. It runs no background jobs, calls no
  market-data providers and never creates securities or candles.
- **Candles** (`/api/stock/:cik/candles`): the server asks service-asset (`GET /asset/security/:cik`) for the stock's
  asset id, then service-candle (`GET /candles/:asset_id`) for its candles, and returns service-candle's answer. It
  never reads `asset_candle`. If either service is down or not configured (`APP__SERVICE_ASSET__URL`/`__KEY`,
  `APP__SERVICE_CANDLE__URL`/`__KEY`), the route answers 503.
- **service-portfolio** handles every `/api/portfolio/...` route. The server checks the user's login, then forwards
  the request there unchanged and returns its answer. If service-portfolio is down or not configured
  (`APP__SERVICE_PORTFOLIO__URL`, `APP__SERVICE_PORTFOLIO__KEY`), those routes answer 503.

See [API.md](API.md) for the endpoints and the migration table from the TypeScript routes.

## Run

```shell
cp .env.example .env    # then fill it in
cargo run --release
```

At startup the server creates the database (e.g. `yield_sync_v1`) if it doesn't exist yet, so the MySQL user needs
`CREATE` permission on it. It then checks that the database has the v1 tables and exits with a clear error if it is pointed at the
old `yield_sync` database.

### Run every service locally

Clone all the service repos into one folder, next to this one:

```
yield-sync/
├── server/
├── service-asset/
├── service-security/
├── service-cryptocurrency/
├── service-candle/
└── service-portfolio/
```

Each needs its own `.env`. Start this server yourself first (it creates the database), then:

```shell
./scripts/run-local.sh           # build each repo one at a time, then open a tmux session with one pane per service (not server)
./scripts/run-local.sh kill      # stop them all
```

- It builds the repos one at a time before starting anything, because several Rust builds at once can run a laptop out of
  memory. On a weak machine, also cap the cores: `CARGO_BUILD_JOBS=2 ./scripts/run-local.sh`.
- The top-left pane shows whether each service (server included) answers on its local port (8080–8085), refreshed
  every 10 seconds.
- Running it again while the session is up just reattaches.
- Ctrl-C in a pane stops that one service and leaves a shell; up-arrow + Enter restarts it.
- If your repos live somewhere else, set `YIELD_SYNC_ROOT=/path/to/folder`.
- Needs `tmux`.

Docker:

```shell
docker build -t yield-sync-server .
docker run --env-file .env -p 8080:8080 yield-sync-server
```

## Tests

```shell
cargo test                                   # unit tests
```

Database-backed tests and the end-to-end smoke test need a fresh `yield_sync_v1` that every service has set up (start
each once, in deploy order), loaded with the test data:

```shell
mysql yield_sync_v1 < tests/integration/seed.sql
TEST_DATABASE_URL=mysql://root:password@127.0.0.1:3306/yield_sync_v1 cargo test -- --ignored --test-threads=1

# reload the seed, start service-asset, service-candle and service-portfolio, start the server with
# ENABLE_USER_CREATION=true and its APP__SERVICE_*__URL/KEY pointing at them, then:
BASE_URL=http://127.0.0.1:8080 python3 tests/integration/smoke_test.py
```

Both modify data, so reload `seed.sql` before each run.
