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

const BASE_DELAY = 2000;
const MAX_DELAY = 60000 * 5;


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

	let ws: WebSocket | null = null;

	let reconnectAttempts = 0;


	const decodeReason = (reason: Buffer) =>
	{
		return reason instanceof Buffer && reason.length > 0 ? reason.toString("utf8") : "(no reason provided)";
	};


	const connectWebSocket = () =>
	{
		logger.info(`⏳ ${LABEL} Connecting to Massive Inc websocket..`);

		ws = new WebSocket(`${socketUrl}/stocks`);

		/**
		 * On successful connection
		 */
		ws.on("open", () =>
		{
			logger.info(`🟢 ${LABEL} Connected to Massive.`);

			reconnectAttempts = 0;

			// Authenticate
			ws!.send(
				JSON.stringify({
					action: "auth",
					params: process.env.API__MASSIVE__KEY,
				})
			);

			logger.info(`⏳ ${LABEL} Authenticating..`);
		}).on(
			"message",
			async (raw) =>
			{
				let messages;

				try
				{
					messages = JSON.parse(raw.toString());
				}
				catch (err)
				{
					logger.error(`${LABEL} Failed to parse message`, err);
					return;
				}

				for (const msg of messages)
				{
					// Auth success → subscribe
					if (msg.ev === "status" && msg.status === "auth_success")
					{
						logger.info(`🟢 ${LABEL} Authentication successful. Subscribing to "AM.*"..`);

						ws!.send(
							JSON.stringify({
								action: "subscribe",
								params: "AM.*",
							})
						);

						continue;
					}

					// Candlestick minute data
					if (msg.ev === "AM")
					{
						if (BLACK_LISTED_SYMBOLS.includes(msg.sym.toUpperCase()))
						{
							continue;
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
							logger.info(
								`${LABEL} Error occured for symbol ${msg.sym} to see error enable debug logging`
							);

							logger.debug(`${LABEL} DB insert error:`, err);
						}
					}
				}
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
				const reasonText = decodeReason(reason);

				logger.error(`🔴 ${LABEL} WebSocket closed. Code=${code} Reason=${reasonText}`);

				// Prevent old socket from being used
				ws = null;

				reconnectAttempts++;

				const delay = Math.min(BASE_DELAY * 2 ** reconnectAttempts, MAX_DELAY);

				logger.info(
					`⏳ ${LABEL} Reconnecting in ${(delay / 1000).toFixed(1)} seconds (attempt ${reconnectAttempts})..`
				);

				setTimeout(connectWebSocket, delay);
			}
		);
	}


	connectWebSocket();
};
