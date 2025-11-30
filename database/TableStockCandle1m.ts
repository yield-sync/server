import mysql from "mysql2";

import Table from "./Table";
import config from "../config";

import { CreateStockCandle1m } from "./row/IStockCandle1m";


export default class TableStockCandle1m extends
	Table
{
	constructor(mySQLPool: mysql.Pool)
	{
		super(mySQLPool);
	}


	/**
	* @implements Database
	* @param stockCik
	* @param date
	* @param epsEstimated
	* @param epsActual
	* @param revenueEstimated
	* @param revenueActual
	*/
	override createRow = async (stockEarnings: CreateStockCandle1m): Promise<void> =>
	{
		await this.mySQLPool.promise().query(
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
	* @param symbol
	*/
	public deleteOldCandlesBySymbol = async (symbol: string): Promise<void> =>
	{
		await this.mySQLPool.promise().query(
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
				symbol,
				symbol,
				Number(config.app.candlesticks.maximumCandlesPerInterval),
			]
		);
	};

	/**
	* @param symbol
	* @param start
	* @param end
	* @returns
	*/
	public selectBySymbolStartEnd = async (symbol: string, start: number, end: number): Promise<any[]> =>
	{
		const [
			candles,
		]: any[
		] = await this.mySQLPool.promise().query(
			`
				SELECT *
				FROM stock_candle_1m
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

	public selectBySymbol = async (symbol: string): Promise<IStockCandle1m[]> =>
	{
		let [
			stocks,
		] = await this.mySQLPool.promise().query<IStockCandle1m[]>(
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
					stock_candle_1m
				WHERE
					symbol = ?
				ORDER BY
					start
				DESC
				LIMIT
					1440
				;
			`,
			[
				// Identifier
				symbol,
			]
		);

		return stocks;
	};

	public selectDistinctSymbolsFrom1mCandle = async (mySQLPool: mysql.Pool): Promise<string[]> =>
	{
		let symbols: string[] = [];

		const [
			rows,
		]: any[
		] = await mySQLPool.promise().query("SELECT DISTINCT symbol FROM stock_candle_1m;");

		for (let i = 0; i < rows.length; i++)
		{
			symbols.push(rows[i].symbol);
		}

		return symbols;
	};
}
