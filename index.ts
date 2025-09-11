import bodyParser from "body-parser";
import history from "connect-history-api-fallback";
import cors from "cors";
import express from "express";
import http from "http";
import mysql from "mysql2";

import type { PoolOptions } from "mysql2/promise";

import config from "./config";
import rateLimiter from "./rate-limiter";
import stockCandleGenerator from "./stock-candle-generator";
import stockEarningsRecoder from "./stock-earnings-recorder";
import webSocketStockFeed from "./websocket-stock-feed";
import routeApi from "./route/api";
import routeApiCryptocurrency from "./route/api/cryptocurrency";
import routeApiPortfolio from "./route/api/portfolio";
import routeApiPortfolioAllocationSector from "./route/api/portfolio-allocation-sector";
import routeApiPortfolioAsset from "./route/api/portfolio-asset";
import routeApiSector from "./route/api/sector";
import routeApiStock from "./route/api/stock";
import routeApiStockCandle1m from "./route/api/stock_candle_1m";
import routeApiStockCandle3m from "./route/api/stock_candle_3m";
import routeApiStockCandle5m from "./route/api/stock_candle_5m";
import routeApiStockCandle15m from "./route/api/stock_candle_15m";
import routeApiStockCandle60m from "./route/api/stock_candle_60m";
import routeApiStockCandle1440m from "./route/api/stock_candle_1440m";
import routeApiUser from "./route/api/user";

import { INTERNAL_SERVER_ERROR, HTTPStatus } from "./constants";


class InitializationError extends
	Error
{}

class WebsocketStockFeedError extends
	Error
{}


if (!config.port)
{
	throw new InitializationError("Missing required port configuration value");
}

if (
	!config.app.database.url && (
		!config.app.database.host ||
		!config.app.database.name ||
		!config.app.database.password ||
		!config.app.database.user
	)
)
{
	throw new InitializationError("Missing required database configuration values");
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

const MYSQL_POOL: mysql.Pool = typeof connectionInput === "string" ? mysql.createPool(
	connectionInput
) : mysql.createPool(
	connectionInput as PoolOptions
).on("connection", (connection) =>
{
	console.log("✅ Server successfully connected to the MySQL Database");
}).on("error", (err) =>
{
	console.error("MySQL Create Pool Error:", err);
});

if (process.env.ENABLE_POLYGON_WEBSOCKET_STOCK_FEED == "true")
{
	webSocketStockFeed(MYSQL_POOL).catch((err) =>
	{
		throw new WebsocketStockFeedError(`❌ WebSocket Stock Feed Error: ${err}`);
	});

	stockCandleGenerator(MYSQL_POOL, 3).catch((err) =>
	{
		throw new Error(`❌ Stock 3m Candle Generator Error: ${err}`);
	});

	stockCandleGenerator(MYSQL_POOL, 5).catch((err) =>
	{
		throw new Error(`❌ Stock 5m Candle Generator Error: ${err}`);
	});

	stockCandleGenerator(MYSQL_POOL, 15).catch((err) =>
	{
		throw new Error(`❌ Stock 15m Candle Generator Error: ${err}`);
	});

	stockCandleGenerator(MYSQL_POOL, 60).catch((err) =>
	{
		throw new Error(`❌ Stock 60m Candle Generator Error: ${err}`);
	});

	stockCandleGenerator(MYSQL_POOL, 1440).catch((err) =>
	{
		throw new Error(`❌ Stock 1440m Candle Generator Error: ${err}`);
	});
}

if (process.env.ENABLE_STOCK_EARNINGS_RECORDER == "true")
{
	const intervalMinutes = process.env.STOCK_EARNINGS_RECORDER_INTERVAL ? Number(
		process.env.STOCK_EARNINGS_RECORDER_INTERVAL
	) : 360;

	stockEarningsRecoder(MYSQL_POOL, intervalMinutes).catch((err) =>
	{
		throw new Error(`❌ Stock Earnings Recorder Error: ${err}`);
	});
}

http.createServer(
	express().use(
		bodyParser.json()
	).use(
		bodyParser.urlencoded({
			extended: false,
		})
	).use(
		cors()
	).use(
		express.static(__dirname + "/static")
	).use(
		rateLimiter.global
	).use(
		history({
			rewrites: [
				{
					from: /^\/api.*$/,
					to: function (context)
					{
						return context.parsedUrl.path;
					},
				},
			],
		})
	).use(
		"/api",
		routeApi()
	).use(
		"/api/cryptocurrency",
		routeApiCryptocurrency(MYSQL_POOL)
	).use(
		"/api/portfolio",
		routeApiPortfolio(MYSQL_POOL)
	).use(
		"/api/portfolio-allocation-sector",
		routeApiPortfolioAllocationSector(MYSQL_POOL)
	).use(
		"/api/portfolio-asset",
		routeApiPortfolioAsset(MYSQL_POOL)
	).use(
		"/api/sector",
		routeApiSector(MYSQL_POOL)
	).use(
		"/api/stock",
		routeApiStock(MYSQL_POOL)
	).use(
		"/api/stock-candle-1m",
		routeApiStockCandle1m(MYSQL_POOL)
	).use(
		"/api/stock-candle-3m",
		routeApiStockCandle3m(MYSQL_POOL)
	).use(
		"/api/stock-candle-5m",
		routeApiStockCandle5m(MYSQL_POOL)
	).use(
		"/api/stock-candle-15m",
		routeApiStockCandle15m(MYSQL_POOL)
	).use(
		"/api/stock-candle-60m",
		routeApiStockCandle60m(MYSQL_POOL)
	).use(
		"/api/stock-candle-1440m",
		routeApiStockCandle1440m(MYSQL_POOL)
	).use(
		"/api/user",
		routeApiUser(MYSQL_POOL)
	).use(
		express.static("frontend/dist")
	).get(
		"*",
		(req: express.Request, res: express.Response) =>
		{
			res.status(HTTPStatus.INTERNAL_SERVER_ERROR).json({
				message: INTERNAL_SERVER_ERROR,
				error: `Route not found: ${req.originalUrl}`,
			});
		}
	)
).listen(
	config.port,
	() =>
	{
		console.log(`🟢 Server Running on Port: ${config.port}`);
	}
);

