class WebsocketStockFeedError extends
	Error
{}

class StockDerivativeCandleGeneratorError extends
	Error
{}

/**
* @dev This script sets up a WebSocket client to connect to the Polygon.io delayed stock feed.
*/
import mysql from "mysql2";

import stockDerivativeCandleGenerator from "./stock-derivative-candle-generator";
import webSocketStockFeed from "./websocket-stock-feed";

require("dotenv").config();


export default async (mySQLPool: mysql.Pool, delayed: boolean = true) =>
{
	webSocketStockFeed(mySQLPool, delayed).catch((err) =>
	{
		throw new WebsocketStockFeedError(`❌ WebSocket Stock Feed Error: ${err}`);
	});

	stockDerivativeCandleGenerator(mySQLPool, 3, delayed).catch((err) =>
	{
		throw new StockDerivativeCandleGeneratorError(`❌ Stock 3m Candle Generator Error: ${err}`);
	});

	stockDerivativeCandleGenerator(mySQLPool, 5, delayed).catch((err) =>
	{
		throw new StockDerivativeCandleGeneratorError(`❌ Stock 5m Candle Generator Error: ${err}`);
	});

	stockDerivativeCandleGenerator(mySQLPool, 15, delayed).catch((err) =>
	{
		throw new StockDerivativeCandleGeneratorError(`❌ Stock 15m Candle Generator Error: ${err}`);
	});

	stockDerivativeCandleGenerator(mySQLPool, 60, delayed).catch((err) =>
	{
		throw new StockDerivativeCandleGeneratorError(`❌ Stock 60m Candle Generator Error: ${err}`);
	});

	stockDerivativeCandleGenerator(mySQLPool, 1440, delayed).catch((err) =>
	{
		throw new StockDerivativeCandleGeneratorError(`❌ Stock 1440m Candle Generator Error: ${err}`);
	});
};
