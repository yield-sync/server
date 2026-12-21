-- Test data for tests/integration/smoke_test.py. Load into a fresh yield_sync_v1 after every service has started once.
-- All users have the password: Password123!  (bcryptjs hash, proving hashes from the TypeScript server still verify)
SET time_zone = '+00:00';


-- Security created the way the synchronizer does it (sector/industry "Other", unpadded CIK)
INSERT INTO asset (id, industry, sector, name, type, security_cik) VALUES (1, 'Other', 'Other', 'Apple Inc.', 'security', '320193');
INSERT INTO security (asset_id, cik) VALUES (1, '320193');
INSERT INTO security_profile (security_cik, sic, entity_type, business_street1, business_city, business_state, business_zip, business_country, phone, website, description)
VALUES ('320193', '3571', 'operating', 'One Apple Park Way', 'Cupertino', 'CA', '95014', 'US', '408-996-1010', 'apple.com', 'Phones');
INSERT INTO security_exchange_ticker (security_cik, exchange, ticker) VALUES ('320193', 'Nasdaq', 'AAPL');

-- Class shares: two tickers, SEC dash format
INSERT INTO asset (id, industry, sector, name, type, security_cik) VALUES (2, 'Other', 'Other', 'Berkshire Hathaway', 'security', '1067983');
INSERT INTO security (asset_id, cik) VALUES (2, '1067983');
INSERT INTO security_exchange_ticker (security_cik, exchange, ticker) VALUES ('1067983', 'NYSE', 'BRK-A'), ('1067983', 'NYSE', 'BRK-B');

-- Security with no ticker and no filings at all
INSERT INTO asset (id, industry, sector, name, type, security_cik) VALUES (3, 'Other', 'Other', 'Tickerless Corp', 'security', '999');
INSERT INTO security (asset_id, cik) VALUES (3, '999');

-- Filings for Apple
INSERT INTO filing (security_cik, accession_number, form, filing_date, report_date, acceptance) VALUES
('320193', '0000320193-25-000001', '10-Q', '2025-05-02', '2025-03-29', '2025-05-02 16:00:00'),
('320193', '0000320193-25-000002', '10-Q', '2025-08-01', '2025-06-28', '2025-08-01 16:00:00'),
('320193', '0000320193-25-000003', '8-K',  '2025-08-01', NULL,         '2025-08-01 16:00:00');
INSERT INTO filing_entity_common_stock_shares_outstanding VALUES ('0000320193-25-000001', '2025-04-18', 'Q2', '2025', 14939315000);
INSERT INTO filing_entity_common_stock_shares_outstanding VALUES ('0000320193-25-000002', '2025-07-18', 'Q3', '2025', 14840390000);
INSERT INTO filing_earnings_per_share_basic VALUES ('0000320193-25-000002', 1.57);
INSERT INTO filing_revenue_from_contract_with_customer VALUES ('0000320193-25-000002', 94036000000, 94036000000);

-- Estimates: one matches a filing report_date, one does not (future)
INSERT INTO security_estimated_earnings_and_revenue VALUES ('320193', '2025-06-28', 1.43, 89000000000);
INSERT INTO security_estimated_earnings_and_revenue VALUES ('320193', '2025-10-30', 1.77, 102000000000);

-- Cryptocurrency
INSERT INTO asset (id, industry, sector, name, type, cryptocurrency_coingecko_id) VALUES (10, 'Decentralized Protocol', 'Layer 1', 'Ethereum', 'cryptocurrency', 'ethereum');
INSERT INTO cryptocurrency (asset_id, coingecko_id, symbol) VALUES (10, 'ethereum', 'eth');

-- User (TINYINT booleans) + portfolio
INSERT INTO user (id, admin, verified, email, password) VALUES (1, 1, 1, 'admin@example.com', '$2a$10$W0CS2289iQ5Q8w3HWbgU0OgJUv8g1/Zs0tQfKGebbW3P3W0Zx76ua');
INSERT INTO user (id, admin, verified, email, password) VALUES (2, 0, 1, 'user@example.com', '$2a$10$W0CS2289iQ5Q8w3HWbgU0OgJUv8g1/Zs0tQfKGebbW3P3W0Zx76ua');
INSERT INTO user (id, admin, verified, email, password, created) VALUES (3, 0, 0, 'stale@example.com', '$2a$10$W0CS2289iQ5Q8w3HWbgU0OgJUv8g1/Zs0tQfKGebbW3P3W0Zx76ua', '2025-01-01 00:00:00');
INSERT INTO portfolio (id, user_id, name) VALUES (1, 1, 'Main');
INSERT INTO portfolio (id, user_id, name) VALUES (2, 2, 'Other user');
INSERT INTO portfolio_allocation_sector (portfolio_id, sector, percent_allocation) VALUES (1, 'Technology', 40.00);

-- 1m candles for AAPL
INSERT INTO asset_candle (asset_id, timeframe, open, close, high, low, volume, start, end, unix_ms_start, unix_ms_end) VALUES
(1, 1, 200.1, 201.2, 201.5, 199.9, 1000, FROM_UNIXTIME(1764000000), FROM_UNIXTIME(1764000060), 1764000000000, 1764000060000),
(1, 1, 201.2, 202.0, 202.4, 201.0, 1500, FROM_UNIXTIME(1764000060), FROM_UNIXTIME(1764000120), 1764000060000, 1764000120000),
(1, 1, 202.0, 200.5, 202.1, 200.2, 900,  FROM_UNIXTIME(1764000120), FROM_UNIXTIME(1764000180), 1764000120000, 1764000180000);

-- Unverified user inside the grace period, with a pending verification pin
INSERT INTO user (id, admin, verified, email, password) VALUES (4, 0, 0, 'new@example.com', '$2a$10$W0CS2289iQ5Q8w3HWbgU0OgJUv8g1/Zs0tQfKGebbW3P3W0Zx76ua');
INSERT INTO user_verification (user_id, pin, created) VALUES (4, 'ABC234', UTC_TIMESTAMP());

-- Recovery pins: valid for user 2, expired for user 1
INSERT INTO user_recovery (user_id, pin, created) VALUES (2, 'XYZ789', UTC_TIMESTAMP());
INSERT INTO user_recovery (user_id, pin, created) VALUES (1, 'OLD111', '2025-01-01 00:00:00');
