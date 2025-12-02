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
	readonly LABEL: string = "💹 [StockCandleGeneratorDerivatives]";

	readonly MINUTES_15: Milliseconds = 15 * 60 * 1000;
	readonly HOURS_24: Milliseconds = 24 * 60 * 60 * 1000;
	readonly SECONDS_1: Milliseconds = 1000;
	readonly NYC_TIMEZONE_OFFSET: Milliseconds = 300 * 60000;



	private delayedCandles: boolean;
	private initialRun: boolean = true;

	private mySQLPool: mysql.Pool;

	private candleInterval: SupportedCandleInterval;
	private tableStockCandle1m: TableStockCandle1m;


	constructor(mySQLPool: mysql.Pool, candleInterval: SupportedCandleInterval, delayedCandles: boolean)
	{
		this.mySQLPool = mySQLPool;
		this.candleInterval = candleInterval;
		this.delayedCandles = delayedCandles;

		this.tableStockCandle1m = new TableStockCandle1m(this.mySQLPool)
	}


	/**
	* Aggregate Candles
	*/
	private async createCandles()
	{
		const computeHOLCV = (candles: Candle[]): HOLCV =>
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

		if (!SUPPORTED_INTERVALS.includes(this.candleInterval))
		{
			logger.error(`${this.LABEL} Unsupported interval: ${this.candleInterval}`);

			return;
		}

		const symbols: string[] = await this.tableStockCandle1m.selectDistinctSymbolsFrom1mCandle(this.mySQLPool).catch(
			(err) =>
			{
				logger.error(this.LABEL, "error fetching symbols", err);

				return [
				];
			}
		);

		const candleIntervalMS: Milliseconds = this.candleInterval * 60 * 1000;

		const relevantTime: Date = new Date(Date.now() - (this.delayedCandles ? this.MINUTES_15 : 0));

		let end: number;
		let start: number;

		if (this.candleInterval === 1440)
		{
			/**
			* @dev Wait a second just in case we havent passed yesterdays midnight lol
			*/
			end = Math.floor(
				(Date.now() - this.NYC_TIMEZONE_OFFSET) /  this.HOURS_24
			) * this.HOURS_24 + this.NYC_TIMEZONE_OFFSET - this.HOURS_24;

			start = end - this.HOURS_24;

			logger.info(
				`${this.LABEL} 1440 candle interval ${new Date(start)} - ${new Date(end)} | (${start} - ${end})`
			);
		}
		else
		{
			end = Math.floor(relevantTime.getTime() / candleIntervalMS) * candleIntervalMS;
			start = end - candleIntervalMS;
		}

		logger.debug(
			`${this.LABEL} [${this.candleInterval}m] Creating candle for interval ${
				new Date(start).toLocaleTimeString()
			} - ${
				new Date(end).toLocaleTimeString()
			}..`
		);

		for (const symbol of symbols)
		{
			try
			{
				if (this.candleInterval == 3)
				{
					const tableStockCandle3m: TableStockCandle3m = new TableStockCandle3m(this.mySQLPool);

					const candles = await this.tableStockCandle1m.selectBySymbolStartEnd(symbol, start, end);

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
					const tableStockCandle5m: TableStockCandle5m = new TableStockCandle5m(this.mySQLPool);

					const candles = await this.tableStockCandle1m.selectBySymbolStartEnd(symbol, start, end);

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
				logger.error(`${this.LABEL} error for symbol ${symbol}: ${error}`);
			}
		}
	}

	/**
	* Generate the candles
	*/
	public async createCandlesRecursively()
	{
		/**
		* Compute milliseconds until next boundary for the given interval.
		* For minute-based intervals this returns time until the next x-minute mark.
		* For daily (1440) it returns time until midnight in America/New_York.
		*
		* @returns number of milliseconds until the next boundary
		*/
		const computeMsUntilNextBoundary = (): number =>
		{
			const nowNY = DateTime.fromJSDate(new Date()).setZone("America/New_York");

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

		const delay: Milliseconds = computeMsUntilNextBoundary() + (
			this.initialRun && this.delayedCandles ? this.MINUTES_15 : 0
		);

		this.initialRun = false;

		const timeAtEndOfDelay = new Date(Date.now() + delay).toLocaleTimeString(
			"en-US",
			{
				timeZone: "America/New_York",
			}
		);

		logger.debug(
			`${this.LABEL} [${this.candleInterval}m] Waiting to create candle at ${timeAtEndOfDelay} (T-plus ${delay / 1000}s)`
		);

		await new Promise((resolve) => setTimeout(resolve, delay));

		this.createCandles();

		this.createCandlesRecursively();
	}
};
