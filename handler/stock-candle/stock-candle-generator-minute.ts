/**
* @dev This script sets up a WebSocket client to connect to the API delayedCandles stock feed.
*/
require("dotenv").config();

import mysql from "mysql2";
import WebSocket from "ws";

import DatabaseStockCandle1m from "../../database/DatabaseStockCandle1m";
import logger from "../../util/logger";


const LABEL: string = `[stock-candle-generator-minute]`;

const BLACK_LISTED_SYMBOLS: string[] = process.env.BLACK_LISTED_SYMBOLS?.split(',') ?? [];

const connectionInterval = 60000;

let connectionAttempt = 0;


export default async (mySQLPool: mysql.Pool, delayedCandles: boolean) =>
{
	logger.info(`🟢 ${LABEL} Running`);

	if (!process.env.API__MASSIVE__KEY)
	{
		throw new Error(`❌ ${LABEL} API key not set in environment variables`);
	}

	let socketUrl: string = "wss://delayed.massive.com";

	if (!delayedCandles)
	{
		socketUrl = "wss://socket.massive.com";
	}

	const databaseStockCandle1m = new DatabaseStockCandle1m(mySQLPool);

	const ws = new WebSocket(`${socketUrl}/stocks`);

	const connectWebSocket = () =>
	{
		logger.info(`⏳ ${LABEL} Connecting to Massive Inc websocket..`);

		ws.send(`{"action":"auth","params":"${process.env.API__MASSIVE__KEY}"}`);

		logger.info(`⏳ ${LABEL} Subscribing to the minute aggregates channel for ALL stocks..`);

		ws.send(`{"action":"subscribe","params":"AM.*"}`);
	};

	ws.on(
		"open",
		() =>
		{
			connectWebSocket();
		}
	).on(
		"message",
		(message) =>
		{
			JSON.parse(message).map(async (msg) =>
			{
				/**
				* Example msg fields
				*	{
				*		"ev": "status",
				*		"status": "auth_success",
				*	}
				* Or
				*	{
				*		"ev": "AM",
				*		"sym": "GTE",
				*		"v": 4110,
				*		"av": 9470157,
				*		"op": 0.4372,
				*		"vw": 0.4488,
				*		"o": 0.4488,
				*		"c": 0.4486,
				*		"h": 0.4489,
				*		"l": 0.4486,
				*		"a": 0.4352,
				*		"z": 685,
				*		"s": 1610144640000,
				*		"e": 1610144700000
				*	}
				*/

				// wait until the message saying authentication was successful, then subscribe to a channel
				if (msg.ev === "status" && msg.status === "auth_success")
				{
					ws.send(
						JSON.stringify({
							action: "subscribe",
							params: "AM.*",
						})
					);

					logger.info(`✅ ${LABEL} Subscribed to the minute aggregates channel!`);

					connectionAttempt = 0;
				}

				// Check for candlestick (minute aggregate) data
				if (msg.ev === "AM")
				{
					if (BLACK_LISTED_SYMBOLS.includes(msg.sym.toUpperCase()))
					{
						return;
					}

					try
					{
						await databaseStockCandle1m.create({
							symbol: msg.sym,
							open: msg.o,
							close: msg.c,
							high: msg.h,
							low: msg.l,
							volume: msg.v,
							unix_ms_start: msg.s,
							unix_ms_end: msg.e,
						});

						await databaseStockCandle1m.deleteOldCandlesBySymbol(msg.sym);
					}
					catch (err)
					{
						logger.info(`${LABEL} DB insert error:`, err);
					}
				}
			});
		}
	).on(
		"error",
		(err) =>
		{
			logger.error(`❌ ${LABEL} Failed to connect`, err);

			return;
		}
	).on(
		"close",
		(code: number, reason: Buffer) =>
		{
			const textReason = (
				reason instanceof Buffer && reason.length > 0
			) ? reason.toString("utf8") : "(no reason provided)";

			logger.error(`WebSocket connection closed. Code: ${code}, Reason: ${textReason}`);

			const connectionIntervalInSeconds = connectionInterval * connectionAttempt / 1000;

			logger.info(
				`⏳ ${LABEL} Attempting to reconnect to Massive Inc. websocket in ${connectionIntervalInSeconds} seconds..`
			);

			setTimeout(() =>
			{
				connectWebSocket();

				connectionAttempt += 5;
			}, connectionInterval * connectionAttempt);
		}
	);
};
