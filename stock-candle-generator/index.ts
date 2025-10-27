class WebsocketStockFeedError extends
	Error
{}

class StockDerivativeCandleGeneratorError extends
	Error
{}


require("dotenv").config();


import mysql from "mysql2";

import stockDerivativeCandleGenerator from "./stock-derivative-candle-generator";
import webSocketStockFeed from "./websocket-stock-feed";

import { SUPPORTED_INTERVALS } from "./constants";


export default async (mySQLPool: mysql.Pool, delayedCandles: boolean = true) =>
{
	if (process.env.ENABLE_WEBSOCKET_STOCK_FEED !== "true")
	{
		console.log("🔴 [stock-candle-generator] WebSocket stock feed is disabled via configuration.");
		return;
	}

	console.log("🟢 [stock-candle-generator] Running");

	webSocketStockFeed(mySQLPool, delayedCandles).catch((err) =>
	{
		throw new WebsocketStockFeedError(`❌ WebSocket Stock Feed Error: ${err}`);
	});

	for (const interval of SUPPORTED_INTERVALS)
	{
		stockDerivativeCandleGenerator(mySQLPool, interval, delayedCandles).catch((err) =>
		{
			throw new StockDerivativeCandleGeneratorError(`❌ Stock ${interval}m Candle Generator Error: ${err}`);
		});
	}
};
