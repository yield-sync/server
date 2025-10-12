import mysql from "mysql2";

import { DateTime } from "luxon";

import { SupportedCandleInterval, SUPPORTED_INTERVALS, SUPPORTED_CANDLE_INTERVAL_QUERIES } from "./constants";
import config from "../config";


const DELAY_15_M_IN_MS: number = 15 * 60 * 1000;


/**
*
* @param mySQLPool {mysql.Pool}
* @param relevantTime
* @param candleInterval
* @returns
*/
async function aggregateCandles(mySQLPool: mysql.Pool, relevantTime: Date, candleInterval: SupportedCandleInterval)
{
	async function getDistinctSymbolsFrom1mCandle(): Promise<any[]>
	{
		// Aggregate Xm candles into Xm candles for each symbol
		const [
			symbols,
		]: any[
		] = await mySQLPool.promise().query("SELECT DISTINCT symbol FROM stock_candle_1m;");

		return symbols;
	}


	function computeIntervalRelevantStartAndEnd(): { start: number, end: number }
	{
		const candleIntervalMS = candleInterval * 60 * 1000;

		// choose the last completed interval relative to relevantTime
		const t = relevantTime.getTime();

		// subtract 1ms so that exact boundary yields the previous interval
		const end = Math.floor((t - 1) / candleIntervalMS) * candleIntervalMS;

		// start is one full interval before end
		const start = end - candleIntervalMS;

		return { start, end };
	}


	if (!SUPPORTED_INTERVALS.includes(candleInterval))
	{
		console.error(`[stock-candle-generator] Unsupported interval: ${candleInterval}`);
		return;
	}

	const { start, end } = computeIntervalRelevantStartAndEnd();

	const startISO = new Date(start).toISOString();

	const endISO = new Date(end).toISOString();

	console.log(
		`[stock-candle-generator] Generating ${candleInterval} min candles for interval ${startISO} - ${endISO}..`
	);

	const symbols = await getDistinctSymbolsFrom1mCandle().catch((err) =>
	{
		console.error("[stock-candle-generator] error fetching symbols", err);

		return [];
	});


	for (const row of symbols)
	{
		const symbol = row.symbol;

		try
		{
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
		catch (error)
		{
			console.error(`[candle-generator] error for symbol ${row.symbol}`, error);
		}
	}
}

/**
* Compute milliseconds until next boundary for the given interval.
* For minute-based intervals this returns time until the next x-minute mark.
* For daily (1440) it returns time until midnight in America/New_York.
*
* @param candleInterval SupportedCandleInterval
* @returns number of milliseconds until the next boundary
*/
function computeMsUntilNextBoundary(candleInterval: SupportedCandleInterval): number
{
	if (candleInterval === 1440)
	{
		const nowNY = DateTime.now().setZone("America/New_York");
		const nextMidnight = nowNY.plus({ days: 1 }).startOf('day');

		return nextMidnight.toMillis() - nowNY.toMillis();
	}

	const now = DateTime.now();

	return (
		candleInterval - (new Date(now).getMinutes() % candleInterval)
	) * 60 * 1000 - new Date(now).getSeconds() * 1000 - new Date(now).getMilliseconds();
}

export default async (mySQLPool: mysql.Pool, candleInterval: SupportedCandleInterval, delayedCandles: boolean) =>
{
	async function generator()
	{
		const relevantTime: Date = new Date(delayedCandles ? Date.now() - DELAY_15_M_IN_MS : Date.now());

		await aggregateCandles(mySQLPool, relevantTime, candleInterval);

		const nextDelay = computeMsUntilNextBoundary(candleInterval);

		const timeFromNow = new Date(Date.now() + nextDelay).toLocaleTimeString();

		console.log(
			`[stock-candle-generator]`,
			`Waiting till ${timeFromNow} (${nextDelay / 1000}s) to generate ${candleInterval} min candle again..`
		);

		setTimeout(generator, nextDelay);

	}

	let startAggregationDelay = computeMsUntilNextBoundary(candleInterval);

	if (delayedCandles)
	{
		startAggregationDelay += DELAY_15_M_IN_MS;
	}

	const timeFromNow = new Date(Date.now() + startAggregationDelay).toLocaleTimeString("en-US", {
		timeZone: "America/New_York",
	});

	console.log(
		`[stock-candle-generator]`,
		`Waiting till ${timeFromNow} (${startAggregationDelay / 1000}s) to generate ${candleInterval} min candle..`
	);

	// Start the recursive scheduler after the initial delay
	setTimeout(generator, startAggregationDelay);
};
