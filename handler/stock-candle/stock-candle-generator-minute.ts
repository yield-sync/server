/**
* @dev This script sets up a WebSocket client to connect to the API delayedCandles stock feed.
*/
import mysql from "mysql2";
import WebSocket from "ws";

import config from "../../config";
import logger from "../../util/logger";

require("dotenv").config();


const LABEL: string = `[stock-candle-generator-minute]`;

const BLACK_LISTED_SYMBOLS: string[] = process.env.BLACK_LISTED_SYMBOLS?.split(',') ?? [];

const connectionInterval = 60000;

let connectionAttempt = 0;


export default async (mySQLPool: mysql.Pool, delayedCandles: boolean) =>
{
	logger.info(`🟢 ${LABEL} Websocket Stock Feed Running`);

	if (!process.env.API__MASSIVE__KEY)
	{
		throw new Error(`❌ ${LABEL} Polygon Websocket Stock Feed Error: API key not set in environment variables`);
	}

	let socketUrl: string = "wss://delayed.massive.com";

	if (!delayedCandles)
	{
		socketUrl = "wss://socket.massive.com";
	}

	// create a 15-min delay websocket client using the polygon client-js library
	const ws = new WebSocket(`${socketUrl}/stocks`);

	// Connection Opened:
	ws.on("open", () =>
	{
		logger.info(`⏳ ${LABEL} Connecting to Massive Inc websocket..`);

		ws.send(`{"action":"auth","params":"${process.env.API__MASSIVE__KEY}"}`);

		logger.info(`⏳ ${LABEL} Subscribing to the minute aggregates channel for ALL stocks..`);

		ws.send(`{"action":"subscribe","params":"AM.*"}`);
	});


	ws.on("error", (err) =>
	{
		logger.error(`❌ ${LABEL} Failed to connect`, err);

		return;
	});


	ws.on("message", (data) =>
	{
		data = JSON.parse(data);

		data.map(async (msg) =>
		{
			/**
			* Example msg fields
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
			* Or
			*	{
			*		"ev": "status",
			*		"status": "auth_success",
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
					await mySQLPool.promise().query(
						`
							INSERT INTO
								stock_candle_1m (
								symbol,
								open,
								close,
								high,
								low,
								volume,
								unix_ms_start,
								unix_ms_end,
								start,
								end
							)
							VALUES
								(?, ?, ?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?), FROM_UNIXTIME(?))
							;
						`,
						[
							msg.sym,
							msg.o,
							msg.c,
							msg.h,
							msg.l,
							msg.v,
							msg.s,
							msg.e,
							Math.floor(msg.s / 1000),
							Math.floor(msg.e / 1000),
						]
					);

					await mySQLPool.promise().query(
						`
							DELETE FROM
								stock_candle_1m
							WHERE
								symbol = ?
							AND id NOT IN (
								SELECT id FROM (
									SELECT
										id
									FROM
										stock_candle_1m
									WHERE
										symbol = ?
									ORDER BY
										unix_ms_start
									DESC
									LIMIT ?
								) AS recent
							);
						`,
						[
							msg.sym,
							msg.sym,
							config.app.candlesticks.maximumCandlesPerInterval,
						]
					);
				}
				catch (err)
				{
					logger.info(`${LABEL} DB insert error:`, err);
				}
			}
		});
	});

	ws.on('close', function close(code, reason)
	{
		logger.error(`WebSocket connection closed. Code: ${code}, Reason: ${reason.toString()}`);

		const connectionIntervalInSeconds = connectionInterval * connectionAttempt / 1000;

		logger.info(
			`⏳ ${LABEL} Attempting to reconnect to Massive Inc. websocket in ${connectionIntervalInSeconds} seconds..`
		);

		// Implement reconnection logic here if desired
		setTimeout(() => {
			ws.send(`{"action":"auth","params":"${process.env.API__MASSIVE__KEY}"}`);

			logger.debug(`⏳ ${LABEL} Subscribing to the minute aggregates channel for ALL stocks..`);

			ws.send(`{"action":"subscribe","params":"AM.*"}`);

			connectionAttempt += 5;
		}, connectionInterval * connectionAttempt);
	});
};
