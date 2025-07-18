import mysql from "mysql2";


export default class DBHandlerStockCandle1m
{
	private mySQLPool: mysql.Pool;


	constructor(mySQLPool: mysql.Pool)
	{
		this.mySQLPool = mySQLPool;
	}

	public getStockCandle1mBySymbol = async (symbol: string): Promise<any[]> =>
	{
		let [
			stocks,
		] = await this.mySQLPool.promise().query<any[]>(
			"SELECT * FROM stock_candle_1m WHERE symbol = ?;",
			[
				symbol,
			]
		);

		return stocks;
	};
}
