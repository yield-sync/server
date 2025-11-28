import mysql from "mysql2";

import IDatabaseStockCandle from "./DatabaseStockCandle";
import config from "../config";

import { CreateStockCandle1440m } from "./row/IStockCandle1440m";


export default class DatabaseStockCandle1440m extends
	IDatabaseStockCandle
{
	constructor(mySQLPool: mysql.Pool)
	{
		super(mySQLPool);
	}


	/**
	* @implements IDatabase
	* @param stockCik
	* @param date
	* @param epsEstimated
	* @param epsActual
	* @param revenueEstimated
	* @param revenueActual
	*/
	public create = async (stockEarnings: CreateStockCandle1440m): Promise<void> =>
	{
		await this.mySQLPool.promise().query(
			`
				INSERT INTO
					stock_candle_1440m (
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
				stockEarnings.symbol,
				stockEarnings.open,
				stockEarnings.close,
				stockEarnings.high,
				stockEarnings.low,
				stockEarnings.volume,
				stockEarnings.unix_ms_start,
				stockEarnings.unix_ms_end,
				Math.floor(stockEarnings.unix_ms_start / 1000),
				Math.floor(stockEarnings.unix_ms_end / 1000),
			]
		);
	};


	/**
	* @inheritdoc
	* @param symbol
	* @param start
	* @param end
	* @returns
	*/
	override getBySymbolStartEnd = async (symbol: string, start: number, end: number): Promise<any[]> =>
	{
		const [
			candles,
		]: any[
		] = await this.mySQLPool.promise().query(
			`
				SELECT *
				FROM stock_candle_1440m
				WHERE symbol = ?
				AND unix_ms_start >= ?
				AND unix_ms_end < ?
				ORDER BY unix_ms_start ASC;
			`,
			[
				symbol,
				start,
				end,
			]
		);

		return candles;
	};

	/**
	* @implements IDatabaseStockCandle
	* @param symbol
	*/
	override deleteOldCandlesBySymbol = async (symbol: string): Promise<void> =>
	{
		await this.mySQLPool.promise().query(
			`
				DELETE FROM
					stock_candle_1440m
				WHERE
					symbol = ?
				AND id NOT IN (
					SELECT id FROM (
						SELECT
							id
						FROM
							stock_candle_1440m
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
				symbol,
				symbol,
				Number(config.app.candlesticks.maximumCandlesPerInterval),
			]
		);
	};


	public getStockCandle1440mBySymbol = async (symbol: string): Promise<any[]> =>
	{
		let [
			stocks,
		] = await this.mySQLPool.promise().query<any[]>(
			`
				SELECT
					open,
					close,
					high,
					low,
					volume,
					start,
					end
				FROM
					stock_candle_1440m
				WHERE
					symbol = ?
				ORDER BY
					start
				DESC
				LIMIT
					43200
				;
			`,
			[
				// Identifier
				symbol,
			]
		);

		return stocks;
	};
}
