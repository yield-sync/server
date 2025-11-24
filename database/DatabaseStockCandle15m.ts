import mysql from "mysql2";

import Database from "./Database";


export default class DatabaseStockCandle15m extends
	Database
{
	private mySQLPool: mysql.Pool;


	constructor(mySQLPool: mysql.Pool)
	{
		super();

		this.mySQLPool = mySQLPool;
	}

	public getStockCandle15mBySymbol = async (symbol: string): Promise<any[]> =>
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
					stock_candle_15m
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
}
