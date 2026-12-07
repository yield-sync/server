# Yield Sync Server

Rust API server for Yield Sync (axum + sqlx on MySQL). It replaces the TypeScript server and works on the
`yield_sync_v1` schema.

- **database-initializer** builds the schema. This server never creates tables.
- **database-security-synchronizer** fills securities, tickers and filings from the SEC.
- **candle-generator** (separate repo) stores Massive minute candles and builds the 3m/5m/15m/60m/daily rollups, only
  for securities already in the database.
- **This server** handles users and portfolios and serves the data the other services write. It runs no background
  jobs, calls no market-data providers and never creates securities or candles.

See [API.md](API.md) for the endpoints and the migration table from the TypeScript routes.

## Run

```shell
cp .env.example .env    # then fill it in
cargo run --release
```

At startup the server checks that the database has the v1 tables and exits with a clear error if it is pointed at the
old `yield_sync` database.

Docker:

```shell
docker build -t yield-sync-server .
docker run --env-file .env -p 5000:5000 yield-sync-server
```

## Tests

```shell
cargo test                                   # unit tests
```

Database-backed tests and the end-to-end smoke test need a fresh `yield_sync_v1` built by database-initializer, loaded
with the test data:

```shell
mysql yield_sync_v1 < tests/integration/seed.sql
TEST_DATABASE_URL=mysql://root:password@127.0.0.1:3306/yield_sync_v1 cargo test -- --ignored --test-threads=1

# reload the seed, start the server with ENABLE_USER_CREATION=true, then:
BASE_URL=http://127.0.0.1:5000 python3 tests/integration/smoke_test.py
```

Both modify data, so reload `seed.sql` before each run.
