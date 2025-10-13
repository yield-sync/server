import mysql from "mysql2";

import { DateTime } from "luxon";

import { SupportedCandleInterval, SUPPORTED_INTERVALS, SUPPORTED_CANDLE_INTERVAL_QUERIES } from "./constants";
import config from "../config";


const DELAY_15_M_IN_MS: number = 15 * 60 * 1000;
const LABEL: string = `[stock-candle-generator]`;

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
		console.error(LABEL, `Unsupported interval: ${candleInterval}`);
		return;
	}

	const { start, end } = computeIntervalRelevantStartAndEnd();

	const startLocale = new Date(start).toLocaleTimeString();

	const endLocale = new Date(end).toLocaleTimeString();

	console.log(LABEL, `Generating ${candleInterval} min candles for interval ${startLocale} - ${endLocale}..`);

	const symbols = await getDistinctSymbolsFrom1mCandle().catch((err) =>
	{
		console.error(LABEL, "error fetching symbols", err);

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
			console.error(LABEL, `error for symbol ${row.symbol}`, error);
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
function computeMsUntilNextBoundary(relevantTime: Date, candleInterval: SupportedCandleInterval): number
{
	const nowNY = DateTime.fromJSDate(relevantTime).setZone("America/New_York");

	if (candleInterval === 1440)
	{
		const nextMidnight = nowNY.plus({ days: 1 }).startOf('day');

		return nextMidnight.toMillis() - nowNY.toMillis();
	}

	// Round down to the minute
	const now = nowNY.set({ second: 0, millisecond: 0 });

	const remainder = now.minute % candleInterval;

	const minutesToNext = remainder === 0 ? candleInterval : candleInterval - remainder;

	const nextBoundary = now.plus({ minutes: minutesToNext });

	return nextBoundary.toMillis() - nowNY.toMillis();
}

export default async (mySQLPool: mysql.Pool, candleInterval: SupportedCandleInterval, delayedCandles: boolean) =>
{
	delayedCandles = false
	async function generator()
	{
		const relevantTime: Date = delayedCandles ? new Date(Date.now() - DELAY_15_M_IN_MS) : new Date();

		aggregateCandles(mySQLPool, relevantTime, candleInterval);

		const nextDelay = computeMsUntilNextBoundary(relevantTime, candleInterval);

		const timeFromNow = new Date(Date.now() + nextDelay).toLocaleTimeString("en-US", {
			timeZone: "America/New_York",
		});

		console.log(
			LABEL,
			`Waiting till ${timeFromNow} (${nextDelay / 1000}s) to generate ${candleInterval} min candle again..`
		);

		setTimeout(generator, nextDelay);

	}

	let startAggregationDelay = computeMsUntilNextBoundary(new Date(), candleInterval);

	if (delayedCandles)
	{
		startAggregationDelay += DELAY_15_M_IN_MS;
	}

	const timeFromNow = new Date(Date.now() + startAggregationDelay).toLocaleTimeString("en-US", {
		timeZone: "America/New_York",
	});

	console.log(
		LABEL,
		`Waiting till ${timeFromNow} (${startAggregationDelay / 1000}s) to generate ${candleInterval} min candle..`
	);

	// Start the recursive scheduler after the initial delay
	setTimeout(generator, startAggregationDelay);
};
