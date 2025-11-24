import mysql from "mysql2";

import Database from "./Database";


export default class DatabaseStockCandle1m extends
	Database
{
	private mySQLPool: mysql.Pool;


	constructor(mySQLPool: mysql.Pool)
	{
		super();

		this.mySQLPool = mySQLPool;
	}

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
