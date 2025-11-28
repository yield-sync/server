import mysql from "mysql2";

import { DateTime } from "luxon";

import { SupportedCandleInterval, SUPPORTED_INTERVALS } from "./constants";
import logger from "../../util/logger";
import TableStockCandle1m from "../../database/TableStockCandle1m";
import TableStockCandle3m from "../../database/TableStockCandle3m";
import TableStockCandle5m from "../../database/TableStockCandle5m";
import TableStockCandle15m from "../../database/TableStockCandle15m";
import TableStockCandle60m from "../../database/TableStockCandle60m";
import TableStockCandle1440m from "../../database/TableStockCandle1440m";


const MS_15_MINUTES: number = 15 * 60 * 1000;
const LABEL: string = "🔔 [StockCandleGeneratorDerivatives";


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
					const tableStockCandle1m: TableStockCandle1m = new TableStockCandle1m(mySQLPool);
					const tableStockCandle3m: TableStockCandle3m = new TableStockCandle3m(mySQLPool);

					const candles = await tableStockCandle1m.selectBySymbolStartEnd(symbol, start, end);

					if (candles.length === 0) continue;

					const hOLCV: HOLCV = computeHOLCV(candles);

					await tableStockCandle3m.createRow({
						symbol,
						open: hOLCV.open,
						close: hOLCV.close,
						high: hOLCV.high,
						low: hOLCV.low,
						volume: hOLCV.volume,
						unix_ms_start: start,
						unix_ms_end: end,
					});

					await tableStockCandle3m.deleteOldCandlesBySymbol(symbol);

					break;
				}

				case 5: {
					const tableStockCandle1m: TableStockCandle1m = new TableStockCandle1m(mySQLPool);
					const tableStockCandle5m: TableStockCandle5m = new TableStockCandle5m(mySQLPool);

					const candles = await tableStockCandle1m.selectBySymbolStartEnd(symbol, start, end);

					if (candles.length === 0) continue;

					const hOLCV: HOLCV = computeHOLCV(candles);

					await tableStockCandle5m.createRow({
						symbol,
						open: hOLCV.open,
						close: hOLCV.close,
						high: hOLCV.high,
						low: hOLCV.low,
						volume: hOLCV.volume,
						unix_ms_start: start,
						unix_ms_end: end,
					});

					await tableStockCandle5m.deleteOldCandlesBySymbol(symbol);

					break;
				}

				case 15: {
					const tableStockCandle5m: TableStockCandle5m = new TableStockCandle5m(mySQLPool);
					const tableStockCandle15m: TableStockCandle15m = new TableStockCandle15m(mySQLPool);

					const candles = await tableStockCandle5m.selectBySymbolStartEnd(symbol, start, end);

					if (candles.length === 0) continue;

					const hOLCV: HOLCV = computeHOLCV(candles);

					await tableStockCandle15m.createRow({
						symbol,
						open: hOLCV.open,
						close: hOLCV.close,
						high: hOLCV.high,
						low: hOLCV.low,
						volume: hOLCV.volume,
						unix_ms_start: start,
						unix_ms_end: end,
					});

					await tableStockCandle15m.deleteOldCandlesBySymbol(symbol);

					break;
				}

				case 60: {
					const tableStockCandle15m: TableStockCandle15m = new TableStockCandle15m(mySQLPool);
					const tableStockCandle60m: TableStockCandle60m = new TableStockCandle60m(mySQLPool);

					const candles = await tableStockCandle15m.selectBySymbolStartEnd(symbol, start, end);

					if (candles.length === 0) continue;

					const hOLCV: HOLCV = computeHOLCV(candles);

					await tableStockCandle60m.createRow({
						symbol,
						open: hOLCV.open,
						close: hOLCV.close,
						high: hOLCV.high,
						low: hOLCV.low,
						volume: hOLCV.volume,
						unix_ms_start: start,
						unix_ms_end: end,
					});

					await tableStockCandle60m.deleteOldCandlesBySymbol(symbol);

					break;
				}

				case 1440: {
					const tableStockCandle60m: TableStockCandle60m = new TableStockCandle60m(mySQLPool);
					const tableStockCandle1440m: TableStockCandle1440m = new TableStockCandle1440m(mySQLPool);

					const candles = await tableStockCandle60m.selectBySymbolStartEnd(symbol, start, end);

					if (candles.length === 0) continue;

					const hOLCV: HOLCV = computeHOLCV(candles);

					await tableStockCandle1440m.createRow({
						symbol,
						open: hOLCV.open,
						close: hOLCV.close,
						high: hOLCV.high,
						low: hOLCV.low,
						volume: hOLCV.volume,
						unix_ms_start: start,
						unix_ms_end: end,
					});

					await tableStockCandle1440m.deleteOldCandlesBySymbol(symbol);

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
		const relevantTime: Date = delayedCandles ? new Date(Date.now() - MS_15_MINUTES) : new Date();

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

	const initialDelay: number = (delayedCandles ? MS_15_MINUTES : 0) + computeMsUntilNextBoundary(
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
