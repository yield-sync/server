import mysql from "mysql2";

import Database from "./Database";
import config from "../config";

import { CreateStockCandle1m } from "./row/IStockCandle1m";


export default class DatabaseStockCandle1m extends
	Database
{
	constructor(mySQLPool: mysql.Pool)
	{
		super(mySQLPool);
	}


	/**
	*
	* @param stockCik
	* @param date
	* @param epsEstimated
	* @param epsActual
	* @param revenueEstimated
	* @param revenueActual
	*/
	public create = async (stockEarnings: CreateStockCandle1m): Promise<void> =>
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

	public getStockCandle1mBySymbol = async (symbol: string): Promise<IStockCandle1m[]> =>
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
}
