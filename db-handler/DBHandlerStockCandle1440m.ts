import mysql from "mysql2";


export default class DBHandlerStockCandle1m
{
	private mySQLPool: mysql.Pool;


	constructor(mySQLPool: mysql.Pool)
	{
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
