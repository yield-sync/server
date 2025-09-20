type SQLCommand = string;

class DBBuilderError extends
	Error
{}

import mysql from "mysql2";
import type { PoolOptions } from "mysql2/promise";

import config from "../config";
import { stockExchanges } from "../constants";


const sQLStockExchanges: string = stockExchanges.map((n) =>
{
	return `'${n.toLowerCase()}'`;
}).join(", ");


const nonDependantTables: SQLCommand[] = [
	// industry
	`
		CREATE TABLE IF NOT EXISTS industry (
			industry VARCHAR(255) NOT NULL UNIQUE PRIMARY KEY
		);
	`,
	// query_cryptocurrency
	`
		CREATE TABLE IF NOT EXISTS query_cryptocurrency (
			id INT AUTO_INCREMENT PRIMARY KEY,
			query VARCHAR(10) NOT NULL,
			last_updated DATETIME NOT NULL,
			UNIQUE KEY unique_query (query)
		);
	`,
	// sector
	`
		CREATE TABLE IF NOT EXISTS sector (
			sector VARCHAR(255) NOT NULL UNIQUE PRIMARY KEY
		);
	`,
];

const userTables: SQLCommand[] = [
	// user
	`
		CREATE TABLE IF NOT EXISTS user (
			id INT NOT NULL AUTO_INCREMENT,
			email VARCHAR(255) NOT NULL,
			password VARCHAR(255) NOT NULL,
			admin BIT(1) DEFAULT 0,
			verified BIT(1) DEFAULT 0,
			created DATETIME DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (id),
			UNIQUE(email)
		)
	`,
	// recovery
	`
		CREATE TABLE IF NOT EXISTS recovery (
			id INT NOT NULL AUTO_INCREMENT,
			user_id INT NOT NULL UNIQUE,
			pin CHAR(6) NOT NULL CHECK (CHAR_LENGTH(pin) = 6),
			attempts TINYINT UNSIGNED NOT NULL DEFAULT 0 CHECK (attempts <= 3),
			created DATETIME DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (id),
			FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
		);
	`,
	// verification
	`
		CREATE TABLE IF NOT EXISTS verification (
			id INT NOT NULL AUTO_INCREMENT,
			user_id INT NOT NULL UNIQUE,
			pin CHAR(6) NOT NULL CHECK (CHAR_LENGTH(pin) = 6),
			attempts TINYINT UNSIGNED NOT NULL DEFAULT 0 CHECK (attempts <= 3),
			created DATETIME DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (id),
			FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
		);
	`,
];

const cryptocurrencyTables: SQLCommand[] = [
	// cryptocurrency
	`
		CREATE TABLE IF NOT EXISTS cryptocurrency (
			id VARCHAR(255) NOT NULL UNIQUE PRIMARY KEY,
			symbol VARCHAR(50) NOT NULL,
			name VARCHAR(100) NOT NULL,
			industry VARCHAR(255) NOT NULL,
			sector VARCHAR(255) NOT NULL,

			FOREIGN KEY (industry) REFERENCES industry(industry) ON DELETE CASCADE,
			FOREIGN KEY (sector) REFERENCES sector(sector) ON DELETE CASCADE
		);
	`,
	// cryptocurrency_platform
	`
		CREATE TABLE IF NOT EXISTS cryptocurrency_platform (
			id INT PRIMARY KEY AUTO_INCREMENT,
			cryptocurrency_id VARCHAR(255) NOT NULL,
			platform VARCHAR(50) NOT NULL,
			address VARCHAR(100) NOT NULL,
			FOREIGN KEY (cryptocurrency_id) REFERENCES cryptocurrency(id)
		);
	`,
];

const stockTables: SQLCommand[] = [
	// stock
	`
		CREATE TABLE IF NOT EXISTS stock (
			cik VARCHAR(12) NOT NULL UNIQUE PRIMARY KEY,

			symbol VARCHAR(12) NOT NULL UNIQUE,

			exchange VARCHAR(10) NOT NULL CHECK (exchange IN (${sQLStockExchanges})),

			industry VARCHAR(255) NOT NULL,
			name VARCHAR(255) NOT NULL,
			sector VARCHAR(255) NOT NULL,

			address VARCHAR(255) NULL DEFAULT NULL,
			ceo VARCHAR(255) NULL DEFAULT NULL,
			city VARCHAR(255) NULL DEFAULT NULL,
			country VARCHAR(255) NULL DEFAULT NULL,
			full_time_employees VARCHAR(255) NULL DEFAULT NULL,
			ipo_date VARCHAR(255) NULL DEFAULT NULL,
			is_etf VARCHAR(255) NULL DEFAULT NULL,
			phone VARCHAR(255) NULL DEFAULT NULL,
			price_on_refresh DECIMAL(12, 6) NOT NULL DEFAULT 0,
			state VARCHAR(255) NULL DEFAULT NULL,
			website VARCHAR(255) NULL DEFAULT NULL,
			zip VARCHAR(255) NULL DEFAULT NULL,

			share_class_shares_outstanding BIGINT NOT NULL DEFAULT 0,
    		weighted_shares_outstanding BIGINT NOT NULL DEFAULT 0,

			description TEXT,

			refreshed_on TIMESTAMP NULL DEFAULT NULL,

			FOREIGN KEY (sector) REFERENCES sector(sector) ON DELETE CASCADE,
			FOREIGN KEY (industry) REFERENCES industry(industry) ON DELETE CASCADE
		);
	`,
	// stock_earnings
	`
		CREATE TABLE IF NOT EXISTS stock_earnings (
			cik VARCHAR(12) NOT NULL,

			report_date DATE NOT NULL,
			eps_estimated DECIMAL(12, 6) NULL,
			eps_actual DECIMAL(12, 6) NULL,
			revenue_estimated BIGINT NULL,
			revenue_actual BIGINT NULL,

			PRIMARY KEY (cik, report_date),

			FOREIGN KEY (cik) REFERENCES stock(cik) ON DELETE CASCADE
		);
	`,
];

const stockCandleTables: SQLCommand[] = [
	// stock_candle_1m
	`
		CREATE TABLE IF NOT EXISTS stock_candle_1m (
			id BIGINT AUTO_INCREMENT PRIMARY KEY,
			symbol VARCHAR(16) NOT NULL,
			open DOUBLE NOT NULL,
			close DOUBLE NOT NULL,
			high DOUBLE NOT NULL,
			low DOUBLE NOT NULL,
			volume BIGINT NOT NULL,
			start DATETIME NOT NULL,
			end DATETIME NOT NULL,
			unix_ms_start BIGINT NOT NULL,
			unix_ms_end BIGINT NOT NULL,
			UNIQUE KEY unique_candle (symbol, unix_ms_start)
		);
	`,
	// stock_candle_3m
	`
		CREATE TABLE IF NOT EXISTS stock_candle_3m (
			id BIGINT AUTO_INCREMENT PRIMARY KEY,
			symbol VARCHAR(16) NOT NULL,
			open DOUBLE NOT NULL,
			close DOUBLE NOT NULL,
			high DOUBLE NOT NULL,
			low DOUBLE NOT NULL,
			volume BIGINT NOT NULL,
			start DATETIME NOT NULL,
			end DATETIME NOT NULL,
			unix_ms_start BIGINT NOT NULL,
			unix_ms_end BIGINT NOT NULL,
			UNIQUE KEY unique_candle (symbol, unix_ms_start)
		);
	`,
	// stock_candle_5m
	`
		CREATE TABLE IF NOT EXISTS stock_candle_5m (
			id BIGINT AUTO_INCREMENT PRIMARY KEY,
			symbol VARCHAR(16) NOT NULL,
			open DOUBLE NOT NULL,
			close DOUBLE NOT NULL,
			high DOUBLE NOT NULL,
			low DOUBLE NOT NULL,
			volume BIGINT NOT NULL,
			start DATETIME NOT NULL,
			end DATETIME NOT NULL,
			unix_ms_start BIGINT NOT NULL,
			unix_ms_end BIGINT NOT NULL,
			UNIQUE KEY unique_candle (symbol, unix_ms_start)
		);
	`,
	// stock_candle_15m
	`
		CREATE TABLE IF NOT EXISTS stock_candle_15m (
			id BIGINT AUTO_INCREMENT PRIMARY KEY,
			symbol VARCHAR(16) NOT NULL,
			open DOUBLE NOT NULL,
			close DOUBLE NOT NULL,
			high DOUBLE NOT NULL,
			low DOUBLE NOT NULL,
			volume BIGINT NOT NULL,
			start DATETIME NOT NULL,
			end DATETIME NOT NULL,
			unix_ms_start BIGINT NOT NULL,
			unix_ms_end BIGINT NOT NULL,
			UNIQUE KEY unique_candle (symbol, unix_ms_start)
		);
	`,
	// stock_candle_60m
	`
		CREATE TABLE IF NOT EXISTS stock_candle_60m (
			id BIGINT AUTO_INCREMENT PRIMARY KEY,
			symbol VARCHAR(16) NOT NULL,
			open DOUBLE NOT NULL,
			close DOUBLE NOT NULL,
			high DOUBLE NOT NULL,
			low DOUBLE NOT NULL,
			volume BIGINT NOT NULL,
			start DATETIME NOT NULL,
			end DATETIME NOT NULL,
			unix_ms_start BIGINT NOT NULL,
			unix_ms_end BIGINT NOT NULL,
			UNIQUE KEY unique_candle (symbol, unix_ms_start)
		);
	`,
	// stock_candle_1440m
	`
		CREATE TABLE IF NOT EXISTS stock_candle_1440m (
			id BIGINT AUTO_INCREMENT PRIMARY KEY,
			symbol VARCHAR(16) NOT NULL,
			open DOUBLE NOT NULL,
			close DOUBLE NOT NULL,
			high DOUBLE NOT NULL,
			low DOUBLE NOT NULL,
			volume BIGINT NOT NULL,
			start DATETIME NOT NULL,
			end DATETIME NOT NULL,
			unix_ms_start BIGINT NOT NULL,
			unix_ms_end BIGINT NOT NULL,
			UNIQUE KEY unique_candle (symbol, unix_ms_start)
		);
	`,
];

const stockFinancialsTables: SQLCommand[] = [
	// stock_financials
	`
		CREATE TABLE IF NOT EXISTS stock_financials (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,

			cik VARCHAR(12) NOT NULL,

			company_name VARCHAR(255) NOT NULL,

			fiscal_year VARCHAR(4) NOT NULL,

			fiscal_period VARCHAR(10) NOT NULL,

			filing_date DATE NOT NULL,
			start_date DATE,
			end_date DATE,
			source_filing_url VARCHAR(512),
			source_filing_file_url VARCHAR(512),

			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

			FOREIGN KEY (cik) REFERENCES stock(cik) ON DELETE CASCADE,

			UNIQUE KEY unique_cik_period (cik, fiscal_year, fiscal_period)
		);
	`,
	// stock_financials - balance_sheet
	`
		CREATE TABLE IF NOT EXISTS stock_financials_balance_sheet (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,

			financial_report_id BIGINT UNSIGNED NOT NULL,

			assets BIGINT,
			current_assets BIGINT,
			noncurrent_assets BIGINT,
			liabilities BIGINT,
			current_liabilities BIGINT,
			noncurrent_liabilities BIGINT,
			equity BIGINT,
			equity_attributable_to_parent BIGINT,
			equity_attributable_to_noncontrolling_interest BIGINT,
			liabilities_and_equity BIGINT,

			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

			FOREIGN KEY (financial_report_id) REFERENCES stock_financials(id) ON DELETE CASCADE
		);
	`,
	// stock_financials - income_statement
	`
		CREATE TABLE IF NOT EXISTS stock_financials_income_statement (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,

			financial_report_id BIGINT UNSIGNED NOT NULL,

			revenues BIGINT,
			gross_profit BIGINT,
			operating_expenses BIGINT,
			operating_income_loss BIGINT,
			net_income_loss BIGINT,
			basic_earnings_per_share DECIMAL(10,4),
			diluted_earnings_per_share DECIMAL(10,4),
			-- Add more fields as needed from Polygon data

			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

			FOREIGN KEY (financial_report_id) REFERENCES stock_financials(id) ON DELETE CASCADE
		);
	`,
	// stock_financials - cash_flow_statement
	`
		CREATE TABLE IF NOT EXISTS stock_financials_cash_flow_statement (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,

			financial_report_id BIGINT UNSIGNED NOT NULL,

			net_cash_flow BIGINT,
			net_cash_flow_from_operating_activities BIGINT,
			net_cash_flow_from_investing_activities BIGINT,
			net_cash_flow_from_financing_activities BIGINT,

			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

			FOREIGN KEY (financial_report_id) REFERENCES stock_financials(id) ON DELETE CASCADE
		);
	`,
];

const portfolioTables: SQLCommand[] = [
	// portfolio
	`
		CREATE TABLE IF NOT EXISTS portfolio (
			id INT NOT NULL AUTO_INCREMENT,
			user_id INT NOT NULL,
			name VARCHAR(255) NOT NULL,
			created DATETIME DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (id),
			FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
		);
	`,
	// portfolio_asset
	`
		CREATE TABLE IF NOT EXISTS portfolio_asset (
			id INT NOT NULL AUTO_INCREMENT,
			portfolio_id INT NOT NULL,

			cryptocurrency_id VARCHAR(255),

			stock_cik VARCHAR(12),

			percent_allocation DECIMAL(5,2) NOT NULL DEFAULT 0.00 CHECK (percent_allocation BETWEEN 0.00 AND 100.00),
			balance DECIMAL(20,8) NOT NULL DEFAULT 0 CHECK (balance >= 0),
			created DATETIME DEFAULT CURRENT_TIMESTAMP,

			sector_override VARCHAR(255) DEFAULT NULL,

			PRIMARY KEY (id),

			FOREIGN KEY (portfolio_id) REFERENCES portfolio(id) ON DELETE CASCADE,
			FOREIGN KEY (cryptocurrency_id) REFERENCES cryptocurrency(id) ON DELETE CASCADE,
			FOREIGN KEY (stock_cik) REFERENCES stock(cik) ON DELETE CASCADE,
			FOREIGN KEY (sector_override) REFERENCES sector(sector) ON DELETE CASCADE,

			UNIQUE KEY unique_portfolio_cryptocurrency (portfolio_id, cryptocurrency_id),
			UNIQUE KEY unique_portfolio_stock (portfolio_id, stock_cik)
		);
	`,
	// portfolio_allocation_sector
	`
		CREATE TABLE IF NOT EXISTS portfolio_allocation_sector (
			id INT NOT NULL AUTO_INCREMENT,
			portfolio_id INT NOT NULL,
			sector VARCHAR(255) NOT NULL,
			percent_allocation DECIMAL(5,2) NOT NULL DEFAULT 0.00 CHECK (percent_allocation BETWEEN 0.00 AND 100.00),

			PRIMARY KEY (id),

			FOREIGN KEY (portfolio_id) REFERENCES portfolio(id) ON DELETE CASCADE,
			FOREIGN KEY (sector) REFERENCES sector(sector) ON DELETE CASCADE,

			UNIQUE KEY unique_portfolio_sector (portfolio_id, sector)
		);
	`,
];

const triggers: SQLCommand[] = [
	// Before Insert - portfolio_asset
	`
		CREATE TRIGGER IF NOT EXISTS before_insert_portfolio_asset
		BEFORE INSERT ON portfolio_asset
		FOR EACH ROW
		BEGIN
			DECLARE total_allocation INT;

			SELECT COALESCE(SUM(percent_allocation), 0)
			INTO total_allocation
			FROM portfolio_asset
			WHERE portfolio_id = NEW.portfolio_id;

			IF total_allocation + NEW.percent_allocation > 100 THEN
				SIGNAL SQLSTATE '45000'
				SET MESSAGE_TEXT = '[before insert] Total percent allocation for the portfolio exceeds 100';
			END IF;
		END;
	`,
	// Before Update - portfolio_asset
	`
		CREATE TRIGGER IF NOT EXISTS before_update_portfolio_asset
		BEFORE UPDATE ON portfolio_asset
		FOR EACH ROW
		BEGIN
			DECLARE total_allocation INT;

			SELECT COALESCE(SUM(percent_allocation), 0)
			INTO total_allocation
			FROM portfolio_asset
			WHERE portfolio_id = NEW.portfolio_id AND id != OLD.id;

			IF total_allocation + NEW.percent_allocation > 100 THEN
				SIGNAL SQLSTATE '45000'
				SET MESSAGE_TEXT = '[before update] Total percent allocation for the portfolio exceeds 100';
			END IF;
		END;
	`,
];

const intialData: SQLCommand[] = [
	`
		INSERT IGNORE INTO sector
			(sector)
		VALUES
			('Basic Materials'),
			('Cash'),
			('Communication Services'),
			('Consumer Cyclical'),
			('Consumer Defensive'),
			('Energy'),
			('Financial Services'),
			('Healthcare'),
			('Industrials'),
			('Macro'),
			('Real Estate'),
			('Technology'),
			('Utilities'),

			('Decentralized Exchange'),
			('Decentralized Exchange Derivatives'),
			('Decentralized Infrastructure'),
			('Decentralized Insurance'),
			('Decentralized Lending'),
			('Decentralized Macro'),
			('Layer Bridge'),
			('Layer 1'),
			('Layer 2'),
			('Liquid Staked Derivatives'),
			('Oracle'),
			('Synthetic Assets'),

			('Other')
		;
	`,
	`
		INSERT IGNORE INTO industry
			(industry)
		VALUES
			('Steel'),
			('Silver'),
			('Other Precious Metals'),
			('Gold'),
			('Copper'),
			('Aluminum'),
			('Paper, Lumber & Forest Products'),
			('Industrial Materials'),
			('Construction Materials'),
			('Chemicals - Specialty'),
			('Chemicals'),
			('Agricultural Inputs'),
			('Telecommunications Services'),
			('Internet Content & Information'),
			('Publishing'),
			('Broadcasting'),
			('Advertising Agencies'),
			('Entertainment'),
			('Travel Lodging'),
			('Travel Services'),
			('Specialty Retail'),
			('Luxury Goods'),
			('Home Improvement'),
			('Residential Construction'),
			('Department Stores'),
			('Personal Products & Services'),
			('Leisure'),
			('Gambling, Resorts & Casinos'),
			('Furnishings, Fixtures & Appliances'),
			('Restaurants'),
			('Auto - Parts'),
			('Auto - Manufacturers'),
			('Auto - Recreational Vehicles'),
			('Auto - Dealerships'),
			('Apparel - Retail'),
			('Apparel - Manufacturers'),
			('Apparel - Footwear & Accessories'),
			('Packaging & Containers'),
			('Tobacco'),
			('Grocery Stores'),
			('Discount Stores'),
			('Household & Personal Products'),
			('Packaged Foods'),
			('Food Distribution'),
			('Food Confectioners'),
			('Agricultural Farm Products'),
			('Education & Training Services'),
			('Beverages - Wineries & Distilleries'),
			('Beverages - Non-Alcoholic'),
			('Beverages - Alcoholic'),
			('Uranium'),
			('Solar'),
			('Oil & Gas Refining & Marketing'),
			('Oil & Gas Midstream'),
			('Oil & Gas Integrated'),
			('Oil & Gas Exploration & Production'),
			('Oil & Gas Equipment & Services'),
			('Oil & Gas Energy'),
			('Oil & Gas Drilling'),
			('Coal'),
			('Shell Companies'),
			('Investment - Banking & Investment Services'),
			('Insurance - Specialty'),
			('Insurance - Reinsurance'),
			('Insurance - Property & Casualty'),
			('Insurance - Life'),
			('Insurance - Diversified'),
			('Insurance - Brokers'),
			('Financial - Mortgages'),
			('Financial - Diversified'),
			('Financial - Data & Stock Exchanges'),
			('Financial - Credit Services'),
			('Financial - Conglomerates'),
			('Financial - Capital Markets'),
			('Banks - Regional'),
			('Banks - Diversified'),
			('Banks'),
			('Asset Management'),
			('Asset Management - Bonds'),
			('Asset Management - Income'),
			('Asset Management - Leveraged'),
			('Asset Management - Cryptocurrency'),
			('Asset Management - Global'),
			('Medical - Specialties'),
			('Medical - Pharmaceuticals'),
			('Medical - Instruments & Supplies'),
			('Medical - Healthcare Plans'),
			('Medical - Healthcare Information Services'),
			('Medical - Equipment & Services'),
			('Medical - Distribution'),
			('Medical - Diagnostics & Research'),
			('Medical - Devices'),
			('Medical - Care Facilities'),
			('Drug Manufacturers - Specialty & Generic'),
			('Drug Manufacturers - General'),
			('Biotechnology'),
			('Waste Management'),
			('Trucking'),
			('Railroads'),
			('Aerospace & Defense'),
			('Marine Shipping'),
			('Integrated Freight & Logistics'),
			('Airlines, Airports & Air Services'),
			('General Transportation'),
			('Manufacturing - Tools & Accessories'),
			('Manufacturing - Textiles'),
			('Manufacturing - Miscellaneous'),
			('Manufacturing - Metal Fabrication'),
			('Industrial - Distribution'),
			('Industrial - Specialties'),
			('Industrial - Pollution & Treatment Controls'),
			('Environmental Services'),
			('Industrial - Machinery'),
			('Industrial - Infrastructure Operations'),
			('Industrial - Capital Goods'),
			('Consulting Services'),
			('Business Equipment & Supplies'),
			('Staffing & Employment Services'),
			('Rental & Leasing Services'),
			('Engineering & Construction'),
			('Security & Protection Services'),
			('Specialty Business Services'),
			('Construction'),
			('Conglomerates'),
			('Electrical Equipment & Parts'),
			('Agricultural - Machinery'),
			('Agricultural - Commodities/Milling'),
			('REIT - Specialty'),
			('REIT - Retail'),
			('REIT - Residential'),
			('REIT - Office'),
			('REIT - Mortgage'),
			('REIT - Industrial'),
			('REIT - Hotel & Motel'),
			('REIT - Healthcare Facilities'),
			('REIT - Diversified'),
			('Real Estate - Services'),
			('Real Estate - Diversified'),
			('Real Estate - Development'),
			('Real Estate - General'),
			('Information Technology Services'),
			('Hardware, Equipment & Parts'),
			('Computer Hardware'),
			('Electronic Gaming & Multimedia'),
			('Software - Services'),
			('Software - Infrastructure'),
			('Software - Application'),
			('Semiconductors'),
			('Media & Entertainment'),
			('Communication Equipment'),
			('Technology Distributors'),
			('Consumer Electronics'),
			('Renewable Utilities'),
			('Regulated Water'),
			('Regulated Gas'),
			('Regulated Electric'),
			('Independent Power Producers'),
			('Diversified Utilities'),
			('General Utilitie')
		;
	`,
	`
		INSERT IGNORE INTO industry
			(industry)
		VALUES
			('Decentralized Exchange'),
			('Decentralized Protocol'),
			('Stablecoin')
		;
	`,
];


/**
* @notice Script to initialize the database
* @param mySQLPool {mysql.Pool} Connection to the database
* @param dBName {string} Name of the database to be affected
* @param reset {boolean} True if DB is to be dropped first
*/
export const dBBuilder = async (mySQLPool: mysql.Pool, dBName: string, reset: boolean = false) =>
{
	if (reset)
	{
		await mySQLPool.promise().query("DROP DATABASE IF EXISTS ??;", [
			dBName,
		]);
	}

	await mySQLPool.promise().query("CREATE DATABASE IF NOT EXISTS ??;", [
		dBName,
	]);

	await mySQLPool.promise().query("USE ??;", [
		dBName,
	]);

	for (const sqlQuery of nonDependantTables)
	{
		await mySQLPool.promise().query(sqlQuery);
	}

	for (const sqlQuery of userTables)
	{
		await mySQLPool.promise().query(sqlQuery);
	}

	for (const sqlQuery of cryptocurrencyTables)
	{
		await mySQLPool.promise().query(sqlQuery);
	}

	for (const sqlQuery of stockTables)
	{
		await mySQLPool.promise().query(sqlQuery);
	}

	for (const sqlQuery of stockCandleTables)
	{
		await mySQLPool.promise().query(sqlQuery);
	}

	for (const sqlQuery of stockFinancialsTables)
	{
		await mySQLPool.promise().query(sqlQuery);
	}

	for (const sqlQuery of portfolioTables)
	{
		await mySQLPool.promise().query(sqlQuery);
	}

	for (const sqlQuery of triggers)
	{
		await mySQLPool.promise().query(sqlQuery);
	}

	for (const sqlQuery of intialData)
	{
		await mySQLPool.promise().query(sqlQuery);
	}
};

/**
* @notice This is the function to build the SQL DB
*/
export async function dBBuilderProduction()
{
	console.log("[db-builder] Initializing SQL database..");

	if (
		!config.app.database.url && (
			!config.app.database.host ||
			!config.app.database.name ||
			!config.app.database.password ||
			!config.app.database.user
		)
	)
	{
		throw new DBBuilderError("Missing SQL database connection values");
	}

	const connectionInput: string | PoolOptions = config.app.database.url ? config.app.database.url : {
		host: config.app.database.host,
		database: config.app.database.name,
		password: config.app.database.password,
		port: Number(config.app.database.port),
		user: config.app.database.user,
		waitForConnections: true,
		connectionLimit: 10,
		queueLimit: 0,
	};

	const mySQLPool: mysql.Pool = typeof connectionInput === "string" ? mysql.createPool(
		connectionInput
	) : mysql.createPool(
	connectionInput as PoolOptions
	).on("connection", (connection) =>
	{
		console.log("[db-builder] ✅ Successfully connected to the MySQL Database");
	}).on("error", (err) =>
	{
		console.error("[error] MySQL Pool:", err);
	});

	try
	{
		// Create the database and run the queries
		await dBBuilder(mySQLPool, config.app.database.name);

		console.log(`[db-builder] Database "${config.app.database.name}" created.`);
	}
	catch (error)
	{
		throw new DBBuilderError("Error initializing the database: " + error);
	}
	finally
	{
		await mySQLPool.promise().end();
	}
};

/**
* @notice Drop DB
* @param dBName {string} Name of database to drop
* @param mySQLPool {mysql.Pool} Connection to the database
*/
export const dBDrop = async (dBName: string, mySQLPool: mysql.Pool) =>
{
	await mySQLPool.promise().query("DROP DATABASE IF EXISTS ??;", [
		dBName,
	]);
};

export default dBBuilder;
