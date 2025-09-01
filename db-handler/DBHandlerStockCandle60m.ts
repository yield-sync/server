import mysql from "mysql2";


export default class DBHandlerStockCandle1m
{
	private mySQLPool: mysql.Pool;


	constructor(mySQLPool: mysql.Pool)
	{
		this.mySQLPool = mySQLPool;
	}

	public getStockCandle60mBySymbol = async (symbol: string): Promise<any[]> =>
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
					stock_candle_60m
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
