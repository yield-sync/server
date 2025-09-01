import mysql from "mysql2";


export default class DBHandlerStockEarnings
{
	private mySQLPool: mysql.Pool;


	constructor(mySQLPool: mysql.Pool)
	{
		this.mySQLPool = mySQLPool;
	}

	public getStockEarningsByCik = async (cik: string, limit: number = 4): Promise<IStockEarnings[]> =>
	{
		let [
			stocksEarnings,
		] = await this.mySQLPool.promise().query<IStockEarnings[]>(
			"SELECT * FROM stock_earnings WHERE cik = ? LIMIT ?;",
			[
				// Identifier
				cik,
				// Limit
				limit
			]
		);

		return stocksEarnings;
	};
}
