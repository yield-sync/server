import mysql from "mysql2";

import { DateTime } from "luxon";

import { SupportedCandleInterval, SUPPORTED_INTERVALS } from "./constants";
import logger from "../../util/logger";
import DatabaseStockCandle1m from "../../database/DatabaseStockCandle1m";
import DatabaseStockCandle3m from "../../database/DatabaseStockCandle3m";
import DatabaseStockCandle5m from "../../database/DatabaseStockCandle5m";
import DatabaseStockCandle15m from "../../database/DatabaseStockCandle15m";
import DatabaseStockCandle60m from "../../database/DatabaseStockCandle60m";
import DatabaseStockCandle1440m from "../../database/DatabaseStockCandle1440m";

const DELAY_15_M_IN_MS: number = 15 * 60 * 1000;
const LABEL: string = `🔔 [StockCandleGeneratorDerivatives]`;

type Candle = {
	high: number;
	open: any;
	low: number;
	close: any;
	volume: any;
};

type HOLCV = Candle;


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

	function computeHOLCV(candles: Candle[]): HOLCV {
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

		return {
			high,
			open,
			low,
			close,
			volume,
		}
	}


	if (!SUPPORTED_INTERVALS.includes(candleInterval))
	{
		logger.error(`${LABEL} Unsupported interval: ${candleInterval}`);
		return;
	}

	const { start, end } = computeIntervalRelevantStartAndEnd();

	const startLocale = new Date(start).toLocaleTimeString();

	const endLocale = new Date(end).toLocaleTimeString();

	logger.debug(`${LABEL} Generating ${candleInterval} min candles for interval ${startLocale} - ${endLocale}..`);

	const symbols = await getDistinctSymbolsFrom1mCandle().catch((err) =>
	{
		logger.error(LABEL, "error fetching symbols", err);

		return [];
	});


	for (const row of symbols)
	{
		const symbol = row.symbol;

		try
		{
			switch (candleInterval)
			{
				case 3: {
					const databaseStockCandle1m: DatabaseStockCandle1m = new DatabaseStockCandle1m(mySQLPool);
					const databaseStockCandle3m: DatabaseStockCandle3m = new DatabaseStockCandle3m(mySQLPool);

					const candles = await databaseStockCandle1m.getBySymbolStartEnd(symbol, start, end);

					if (candles.length === 0) continue;

					const hOLCV: HOLCV = computeHOLCV(candles);

					await databaseStockCandle3m.create({
						symbol,
						open: hOLCV.open,
						close: hOLCV.close,
						high: hOLCV.high,
						low: hOLCV.low,
						volume: hOLCV.volume,
						unix_ms_start: start,
						unix_ms_end: end,
					});

					await databaseStockCandle3m.deleteOldCandlesBySymbol(symbol);

					break;
				}

				case 5: {
					const databaseStockCandle1m: DatabaseStockCandle1m = new DatabaseStockCandle1m(mySQLPool);
					const databaseStockCandle5m: DatabaseStockCandle5m = new DatabaseStockCandle5m(mySQLPool);

					const candles = await databaseStockCandle1m.getBySymbolStartEnd(symbol, start, end);

					if (candles.length === 0) continue;

					const hOLCV: HOLCV = computeHOLCV(candles);

					await databaseStockCandle5m.create({
						symbol,
						open: hOLCV.open,
						close: hOLCV.close,
						high: hOLCV.high,
						low: hOLCV.low,
						volume: hOLCV.volume,
						unix_ms_start: start,
						unix_ms_end: end,
					});

					await databaseStockCandle5m.deleteOldCandlesBySymbol(symbol);

					break;
				}

				case 15: {
					const databaseStockCandle5m: DatabaseStockCandle5m = new DatabaseStockCandle5m(mySQLPool);
					const databaseStockCandle15m: DatabaseStockCandle15m = new DatabaseStockCandle15m(mySQLPool);

					const candles = await databaseStockCandle5m.getBySymbolStartEnd(symbol, start, end);

					if (candles.length === 0) continue;

					const hOLCV: HOLCV = computeHOLCV(candles);

					await databaseStockCandle15m.create({
						symbol,
						open: hOLCV.open,
						close: hOLCV.close,
						high: hOLCV.high,
						low: hOLCV.low,
						volume: hOLCV.volume,
						unix_ms_start: start,
						unix_ms_end: end,
					});

					await databaseStockCandle15m.deleteOldCandlesBySymbol(symbol);

					break;
				}

				case 60: {
					const databaseStockCandle15m: DatabaseStockCandle15m = new DatabaseStockCandle15m(mySQLPool);
					const databaseStockCandle60m: DatabaseStockCandle60m = new DatabaseStockCandle60m(mySQLPool);

					const candles = await databaseStockCandle15m.getBySymbolStartEnd(symbol, start, end);

					if (candles.length === 0) continue;

					const hOLCV: HOLCV = computeHOLCV(candles);

					await databaseStockCandle60m.create({
						symbol,
						open: hOLCV.open,
						close: hOLCV.close,
						high: hOLCV.high,
						low: hOLCV.low,
						volume: hOLCV.volume,
						unix_ms_start: start,
						unix_ms_end: end,
					});

					await databaseStockCandle60m.deleteOldCandlesBySymbol(symbol);

					break;
				}

				case 1440: {
					const databaseStockCandle60m: DatabaseStockCandle60m = new DatabaseStockCandle60m(mySQLPool);
					const databaseStockCandle1440m: DatabaseStockCandle1440m = new DatabaseStockCandle1440m(mySQLPool);

					const candles = await databaseStockCandle60m.getBySymbolStartEnd(symbol, start, end);

					if (candles.length === 0) continue;

					const hOLCV: HOLCV = computeHOLCV(candles);

					await databaseStockCandle1440m.create({
						symbol,
						open: hOLCV.open,
						close: hOLCV.close,
						high: hOLCV.high,
						low: hOLCV.low,
						volume: hOLCV.volume,
						unix_ms_start: start,
						unix_ms_end: end,
					});

					await databaseStockCandle1440m.deleteOldCandlesBySymbol(symbol);

					break;
				}

				default: {
					throw new Error("Something went wrong");
				}
			}
		}
		catch (error)
		{
			logger.error(LABEL, `error for symbol ${row.symbol}`, error);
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
	async function generator()
	{
		const relevantTime: Date = delayedCandles ? new Date(Date.now() - DELAY_15_M_IN_MS) : new Date();

		await aggregateCandles(mySQLPool, relevantTime, candleInterval);

		const nextDelay = computeMsUntilNextBoundary(relevantTime, candleInterval);

		const timeFromNow = new Date(Date.now() + nextDelay).toLocaleTimeString("en-US", {
			timeZone: "America/New_York",
		});

		logger.debug(
			`${LABEL} Next ${candleInterval} min candle at ${timeFromNow} (T-plus ${nextDelay / 1000} seconds)`
		);

		setTimeout(generator, nextDelay);

	}

	const initialDelay: number = (delayedCandles ? DELAY_15_M_IN_MS : 0) + computeMsUntilNextBoundary(
		new Date(),
		candleInterval
	);

	const timeFromNow = new Date(Date.now() + initialDelay).toLocaleTimeString("en-US", {
		timeZone: "America/New_York",
	});

	logger.debug(
		`${LABEL} Next ${candleInterval} min candle at ${timeFromNow} (T-plus ${initialDelay / 1000} seconds)`
	);

	// Start the recursive scheduler after the initial delay
	setTimeout(generator, initialDelay);
};
