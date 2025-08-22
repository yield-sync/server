type SupportedCandleInterval = 3 | 5 | 15 | 60 | 1440;


import mysql from "mysql2";

import { DateTime } from "luxon";

import config from "./config";


const SUPPORTED_INTERVALS: SupportedCandleInterval[] = [
	3,
	5,
	15,
	60,
	1440,
];
const DELAY: number = 15 * 60 * 1000;


async function aggregateCandles(mySQLPool: mysql.Pool, candleInterval: SupportedCandleInterval)
{
	if (!SUPPORTED_INTERVALS.includes(candleInterval))
	{
		throw new Error(`Unsupported candleInterval: ${candleInterval}. Supported intervals: ${SUPPORTED_INTERVALS.join(", ")}`);
	}

	let end;
	let start;

	// Get the current time and round down to the nearest minute (00 seconds)
	const now = new Date();

	if (candleInterval === 1440)
	{
		const today = new Date();
		today.setUTCHours(0, 0, 0, 0);
		start = today.getTime() - DELAY;
		end = start + candleInterval * 60 * 1000;
	}
	else
	{
		now.setSeconds(0, 0);
		end = now.getTime() - DELAY;
		start = end - candleInterval * 60 * 1000;
	}

	console.log(
		"Running candle generation for:", candleInterval,
		"Start (ms):", start, "End (ms):", end,
		"Start:", new Date(start).toLocaleString(), "End:", new Date(end).toLocaleString()
	);

	// Aggregate Xm candles into Xm candles for each symbol
	const [
		symbols,
	]: any[
	] = await mySQLPool.promise().query("SELECT DISTINCT symbol FROM stock_candle_1m");

	for (const row of symbols)
	{
		const symbol = row.symbol;

		let candleSourceQuery: string;
		let insertIntoQuery: string;
		let deleteFromQuery: string;

		switch (candleInterval)
		{
			case 3:
				candleSourceQuery = `
					SELECT *
					FROM stock_candle_1m
					WHERE symbol = ?
					AND unix_ms_start >= ?
					AND unix_ms_end < ?
					ORDER BY unix_ms_start ASC
				`;

				insertIntoQuery = `
					INSERT INTO stock_candle_3m (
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
				`;

				deleteFromQuery = `
					DELETE FROM
						stock_candle_3m
					WHERE
						symbol = ?
					AND id NOT IN (
						SELECT id FROM (
							SELECT id FROM stock_candle_3m WHERE symbol = ? ORDER BY unix_ms_start DESC LIMIT ?
						) AS recent
					);
				`;

				break;
			case 5:
				candleSourceQuery = `
					SELECT *
					FROM stock_candle_1m
					WHERE symbol = ?
					AND unix_ms_start >= ?
					AND unix_ms_end < ?
					ORDER BY unix_ms_start ASC
				`;

				insertIntoQuery = `
					INSERT INTO stock_candle_5m (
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
				`;

				deleteFromQuery = `
					DELETE FROM
						stock_candle_5m
					WHERE
						symbol = ?
					AND id NOT IN (
						SELECT id FROM (
							SELECT id FROM stock_candle_5m WHERE symbol = ? ORDER BY unix_ms_start DESC LIMIT ?
						) AS recent
					);
				`;

				break;

			case 15:
				candleSourceQuery = `
					SELECT *
					FROM stock_candle_5m
					WHERE symbol = ?
					AND unix_ms_start >= ?
					AND unix_ms_end < ?
					ORDER BY unix_ms_start ASC
				`;

				insertIntoQuery = `
					INSERT INTO stock_candle_15m (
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
				`;

				deleteFromQuery = `
					DELETE FROM
						stock_candle_15m
					WHERE
						symbol = ?
					AND id NOT IN (
						SELECT id FROM (
							SELECT id FROM stock_candle_15m WHERE symbol = ? ORDER BY unix_ms_start DESC LIMIT ?
						) AS recent
					);
				`;

				break;

			case 60:
				candleSourceQuery = `
					SELECT *
					FROM stock_candle_15m
					WHERE symbol = ?
					AND unix_ms_start >= ?
					AND unix_ms_end < ?
					ORDER BY unix_ms_start ASC
				`;

				insertIntoQuery = `
					INSERT INTO stock_candle_60m (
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
				`;

				deleteFromQuery = `
					DELETE FROM
						stock_candle_60m
					WHERE
						symbol = ?
					AND id NOT IN (
						SELECT id FROM (
							SELECT id FROM stock_candle_60m WHERE symbol = ? ORDER BY unix_ms_start DESC LIMIT ?
						) AS recent
					);
				`;

				break;

			case 1440:
				candleSourceQuery = `
					SELECT *
					FROM stock_candle_60m
					WHERE symbol = ?
					AND unix_ms_start >= ?
					AND unix_ms_end < ?
					ORDER BY unix_ms_start ASC
				`;

				insertIntoQuery = `
					INSERT INTO stock_candle_1440m (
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
				`;

				deleteFromQuery = `
					DELETE FROM
						stock_candle_1440m
					WHERE
						symbol = ?
					AND id NOT IN (
						SELECT id FROM (
							SELECT id FROM stock_candle_1440m WHERE symbol = ? ORDER BY unix_ms_start DESC LIMIT ?
						) AS recent
					);
				`;

				break;
			default:
				throw Error("Unsopported candleInterval");
		}

		const [
			candles,
		]: any[
		] = await mySQLPool.promise().query(candleSourceQuery, [
			symbol,
			start,
			end,
		]);

		if (candles.length === 0) continue;

		const open = candles[0].open;

		const close = candles[candles.length - 1].close;

		const high = Math.max(...candles.map((c) =>
		{
			return c.high;
		}));

		const low = Math.min(...candles.map((c) =>
		{
			return c.low;
		}));

		const volume = candles.reduce((sum, c) =>
		{
			return sum + c.volume;
		}, 0);

		await mySQLPool.promise().query(
			insertIntoQuery,
			[
				symbol,
				open,
				close,
				high,
				low,
				volume,
				start,
				end,
				Math.floor(start / 1000),
				Math.floor(end / 1000),
			]
		);

		await mySQLPool.promise().query(deleteFromQuery, [
			symbol,
			symbol,
			config.app.candlesticks.maximumCandlesPerInterval,
		]);
	}
}


export default async (mySQLPool: mysql.Pool, candleInterval: SupportedCandleInterval) =>
{
	// Calculate ms until next x-minute mark
	const now = new Date();

	let delay: number;

	if (candleInterval === 1440)
	{
		const now = DateTime.now().setZone("America/New_York");

		const nextMidnight = now.plus({
			days: 1,
		}).startOf("day");

		delay = nextMidnight.toMillis() - Date.now();
	}
	else
	{
		delay = (
			candleInterval - (now.getMinutes() % candleInterval)
		) * 60 * 1000 - now.getSeconds() * 1000  - now.getMilliseconds();
	}

	console.log(
		`Waiting ${delay / 1000} seconds before running ${candleInterval} min trade candle generator..`
	);

	setTimeout(
		() =>
		{
			aggregateCandles(mySQLPool, candleInterval);

			// Run every x minutes after that
			setInterval(() =>
			{
				return aggregateCandles(mySQLPool, candleInterval);
			}, candleInterval * 60 * 1000);
		},
		delay
	);
};
