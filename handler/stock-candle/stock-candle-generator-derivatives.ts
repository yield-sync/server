import mysql from "mysql2";

import { DateTime } from "luxon";

import { SupportedCandleInterval, SUPPORTED_INTERVALS } from "./constants";
import TableStockCandle1m from "../../database/TableStockCandle1m";
import TableStockCandle3m from "../../database/TableStockCandle3m";
import TableStockCandle5m from "../../database/TableStockCandle5m";
import TableStockCandle15m from "../../database/TableStockCandle15m";
import TableStockCandle60m from "../../database/TableStockCandle60m";
import TableStockCandle1440m from "../../database/TableStockCandle1440m";
import logger from "../../util/logger";


type Candle = {
	high: number;
	open: any;
	low: number;
	close: any;
	volume: any;
};

type HOLCV = Candle;


export default class StockCandleGeneratorDerivatives
{
	readonly LABEL: string = "🔔 [StockCandleGeneratorDerivatives]";

	readonly MS_15_MINUTES: Milliseconds = 15 * 60 * 1000;


	private delayedCandles: boolean;

	private mySQLPool: mysql.Pool;

	private candleInterval: SupportedCandleInterval;


	constructor(mySQLPool: mysql.Pool, candleInterval: SupportedCandleInterval, delayedCandles: boolean)
	{
		this.mySQLPool = mySQLPool;
		this.candleInterval = candleInterval;
		this.delayedCandles = delayedCandles;
	}


	/**
	* @param relevantTime
	*/
	private async aggregateCandles(relevantTime: Date)
	{
		async function getDistinctSymbolsFrom1mCandle(): Promise<{ symbol: string }[]>
		{
			// Aggregate Xm candles into Xm candles for each symbol
			const [
				symbols,
			]: any[
			] = await this.mySQLPool.promise().query("SELECT DISTINCT symbol FROM stock_candle_1m;");

			return symbols;
		}

		function computeHOLCV(candles: Candle[]): HOLCV
		{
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
			};
		}

		function computeIntervalRelevantStartAndEnd(_relevantTime: Date): { start: number, end: number }
		{
			const candleIntervalMS = this.candleInterval * 60 * 1000;

			// choose the last completed interval relative to relevantTime
			const t = _relevantTime.getTime();

			// subtract 1ms so that exact boundary yields the previous interval
			const end = Math.floor((t - 1) / candleIntervalMS) * candleIntervalMS;

			// start is one full interval before end
			const start = end - candleIntervalMS;

			return {
				start, end,
			};
		}

		if (!SUPPORTED_INTERVALS.includes(this.candleInterval))
		{
			logger.error(`${this.LABEL} Unsupported interval: ${this.candleInterval}`);

			return;
		}

		const { start, end, }: { start: number, end: number } = computeIntervalRelevantStartAndEnd(relevantTime);

		const startLocale: string = new Date(start).toLocaleTimeString();

		const endLocale: string = new Date(end).toLocaleTimeString();

		logger.debug(
			`${this.LABEL} Generating ${this.candleInterval} min candles for interval ${startLocale} - ${endLocale}..`
		);

		const symbols = await getDistinctSymbolsFrom1mCandle().catch((err) =>
		{
			logger.error(this.LABEL, "error fetching symbols", err);

			return [
			];
		});

		for (const row of symbols)
		{
			const symbol = row.symbol;

			try
			{
				if (this.candleInterval == 3)
				{
					const tableStockCandle1m: TableStockCandle1m = new TableStockCandle1m(this.mySQLPool);
					const tableStockCandle3m: TableStockCandle3m = new TableStockCandle3m(this.mySQLPool);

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
				}
				else if (this.candleInterval == 5)
				{
					const tableStockCandle1m: TableStockCandle1m = new TableStockCandle1m(this.mySQLPool);
					const tableStockCandle5m: TableStockCandle5m = new TableStockCandle5m(this.mySQLPool);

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
				}
				else if (this.candleInterval == 15)
				{
					const tableStockCandle5m: TableStockCandle5m = new TableStockCandle5m(this.mySQLPool);
					const tableStockCandle15m: TableStockCandle15m = new TableStockCandle15m(this.mySQLPool);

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
				}
				else if (this.candleInterval == 60)
				{
					const tableStockCandle15m: TableStockCandle15m = new TableStockCandle15m(this.mySQLPool);
					const tableStockCandle60m: TableStockCandle60m = new TableStockCandle60m(this.mySQLPool);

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
				}
				else if (this.candleInterval == 1440)
				{
					const tableStockCandle60m: TableStockCandle60m = new TableStockCandle60m(this.mySQLPool);
					const tableStockCandle1440m: TableStockCandle1440m = new TableStockCandle1440m(this.mySQLPool);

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
				}
				else
				{
					throw new Error("Something went wrong");
				}
			}
			catch (error)
			{
				logger.error(this.LABEL, `error for symbol ${row.symbol}`, error);
			}
		}
	}

	/**
	* Generate the candles
	*/
	private async generate()
	{
		const relevantTime: Date = this.delayedCandles ? new Date(Date.now() - MS_15_MINUTES) : new Date();

		await this.aggregateCandles(relevantTime);

		const nextDelay = this.computeMsUntilNextBoundary(relevantTime);

		const timeFromNow = new Date(Date.now() + nextDelay).toLocaleTimeString("en-US", {
			timeZone: "America/New_York",
		});

		logger.debug(
			`${this.LABEL} Next ${this.candleInterval} min candle at ${timeFromNow} (T-plus ${nextDelay / 1000} seconds)`
		);

		setTimeout(this.generate, nextDelay);
	}


	/**
	* Compute milliseconds until next boundary for the given interval.
	* For minute-based intervals this returns time until the next x-minute mark.
	* For daily (1440) it returns time until midnight in America/New_York.
	*
	* @param relevantTime {Date}
	* @returns number of milliseconds until the next boundary
	*/
	private computeMsUntilNextBoundary(relevantTime: Date): number
	{
		const nowNY = DateTime.fromJSDate(relevantTime).setZone("America/New_York");

		if (this.candleInterval === 1440)
		{
			const nextMidnight = nowNY.plus({
				days: 1,
			}).startOf("day");

			return nextMidnight.toMillis() - nowNY.toMillis();
		}

		// Round down to the minute
		const now = nowNY.set({
			second: 0, millisecond: 0,
		});

		const remainder = now.minute % this.candleInterval;

		const minutesToNext = remainder === 0 ? this.candleInterval : this.candleInterval - remainder;

		const nextBoundary = now.plus({
			minutes: minutesToNext,
		});

		return nextBoundary.toMillis() - nowNY.toMillis();
	}


	public async main()
	{
		const delay: Milliseconds = this.computeMsUntilNextBoundary(new Date()) + (
			this.delayedCandles ? this.MS_15_MINUTES : 0
		);

		const timeFromNow = new Date(Date.now() + delay).toLocaleTimeString(
			"en-US",
			{
				timeZone: "America/New_York",
			}
		);

		logger.debug(
			`${this.LABEL} Next ${this.candleInterval} min candle at ${timeFromNow} (T-plus ${delay / 1000} seconds)`
		);

		setTimeout(this.generate, delay);
	}
};
