import mysql from "mysql2";


export default class DBHandlerStockEarnings
{
	private mySQLPool: mysql.Pool;


	constructor(mySQLPool: mysql.Pool)
	{
		this.mySQLPool = mySQLPool;
	}

	public getStockEarningsByCik = async (cik: string): Promise<IStockEarnings[]> =>
	{
		let [
			stocksEarnings,
		] = await this.mySQLPool.promise().query<IStockEarnings[]>(
			"SELECT * FROM stock_earnings WHERE cik = ?;",
			[
				cik,
			]
		);

		return stocksEarnings;
	};
}
