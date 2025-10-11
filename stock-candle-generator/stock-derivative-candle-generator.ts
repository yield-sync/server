import mysql from "mysql2";

import { DateTime } from "luxon";

import { SupportedCandleInterval, SUPPORTED_INTERVALS, SUPPORTED_CANDLE_INTERVAL_QUERIES } from "./constants";
import config from "../config";


const DELAY_15_M_IN_MS: number = 15 * 60 * 1000;


async function aggregateCandles(mySQLPool: mysql.Pool, relevantTime: Date, candleInterval: SupportedCandleInterval)
{
	function _computeIntervalRelevantStartAndEnd(): { start: number, end: number }
	{
		const candleIntervalMS = candleInterval * 60 * 1000;

		const now5MinAgo = relevantTime.getTime() - candleIntervalMS;

		const start = now5MinAgo - (now5MinAgo % candleIntervalMS);

		const end = start + candleIntervalMS;

		return { start, end };
	}

	async function _getDistinctSymbolsFrom1mCandle(): Promise<any[]>
	{
		// Aggregate Xm candles into Xm candles for each symbol
		const [
			symbols,
		]: any[
		] = await mySQLPool.promise().query("SELECT DISTINCT symbol FROM stock_candle_1m;");

		return symbols;
	}

	if (!SUPPORTED_INTERVALS.includes(candleInterval))
	{
		console.error(`[stock-candle-generator] Unsupported interval: ${candleInterval}`);
		return;
	}

	const { start, end } = _computeIntervalRelevantStartAndEnd();

	const startISO = new Date(start).toISOString();

	const endISO = new Date(end).toISOString();

	console.log(
		`[stock-candle-generator] Generating ${candleInterval} min candles for interval ${startISO} - ${endISO}`
	);

	const symbols = await _getDistinctSymbolsFrom1mCandle();

	for (const row of symbols)
	{
		const symbol = row.symbol;

		const candleSourceQuery: string = SUPPORTED_CANDLE_INTERVAL_QUERIES[candleInterval].candleSourceQuery;
		const insertIntoQuery: string = SUPPORTED_CANDLE_INTERVAL_QUERIES[candleInterval].insertIntoQuery;
		const deleteFromQuery: string = SUPPORTED_CANDLE_INTERVAL_QUERIES[candleInterval].deleteFromQuery;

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


export default async (mySQLPool: mysql.Pool, candleInterval: SupportedCandleInterval, delayedCandles: boolean) =>
{
	function _calculateDelay(): number
	{
		// Calculate ms until next x-minute mark
		const now = new Date();

		let calculatedDelay: number;

		if (candleInterval === 1440)
		{
			const now = DateTime.now().setZone("America/New_York");

			const nextMidnight = now.plus({
				days: 1,
			}).startOf("day");

			calculatedDelay = nextMidnight.toMillis() - Date.now();
		}
		else
		{
			calculatedDelay = (
				candleInterval - (now.getMinutes() % candleInterval)
			) * 60 * 1000 - now.getSeconds() * 1000 - now.getMilliseconds();
		}

		return calculatedDelay;
	}

	const startAggregationDelay = delayedCandles ? _calculateDelay() + DELAY_15_M_IN_MS : _calculateDelay();

	console.log(
		`Waiting roughly ${
			(startAggregationDelay / 1000 / 60).toFixed(2)
		} minutes before running ${candleInterval} min candle generator..`
	);

	setTimeout(
		() =>
		{
			const relevantTime = delayedCandles ? Date.now() - DELAY_15_M_IN_MS : Date.now();

			// Run once at the start time
			aggregateCandles(mySQLPool, new Date(relevantTime), candleInterval);

			// Run every x minutes after that
			setInterval(
				() =>
				{
					const relevantTime = delayedCandles ? Date.now() - DELAY_15_M_IN_MS : Date.now();
					return aggregateCandles(mySQLPool, new Date(relevantTime), candleInterval);
				}, candleInterval * 60 * 1000
			);
		},
		startAggregationDelay
	);
};
