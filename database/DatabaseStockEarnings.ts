import mysql from "mysql2";

import Database from "./Database";


export default class DatabaseStockEarnings extends
	Database
{
	private mySQLPool: mysql.Pool;


	constructor(mySQLPool: mysql.Pool)
	{
		super();

		this.mySQLPool = mySQLPool;
	}


	/**
	*
	* @param cik
	* @param limit
	* @returns
	*/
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

	/**
	*
	* @param stockCik
	* @param date
	* @param epsEstimated
	* @param epsActual
	* @param revenueEstimated
	* @param revenueActual
	*/
	public createStockEarnings = async (
		stockCik: string,
		date: string,
		epsEstimated: string,
		epsActual: string,
		revenueEstimated: string,
		revenueActual: string,
	): Promise<void> =>
	{
		await this.mySQLPool.promise().query(
			`
				INSERT INTO stock_earnings
					(cik, report_date, eps_estimated, eps_actual, revenue_estimated, revenue_actual)
				VALUES
					(?, ?, ?, ?, ?, ?)
				ON DUPLICATE KEY UPDATE
					eps_estimated = VALUES(eps_estimated),
					eps_actual = VALUES(eps_actual),
					revenue_estimated = VALUES(revenue_estimated),
					revenue_actual = VALUES(revenue_actual)
				;
			`,
			[
				stockCik,
				date,
				epsEstimated,
				epsActual,
				revenueEstimated,
				revenueActual,
			]
		);
	};
}
