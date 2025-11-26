import mysql from "mysql2";

import Database from "./Database";
import IStockEarnings, { CreateStockEarnings } from "../database/row/IStockEarnings";


export default class DatabaseStockEarnings extends
	Database
{
	constructor(mySQLPool: mysql.Pool)
	{
		super(mySQLPool);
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
	public createStockEarnings = async (stockEarnings: CreateStockEarnings): Promise<void> =>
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
				stockEarnings.cik,
				stockEarnings.date,
				stockEarnings.epsEstimated,
				stockEarnings.epsActual,
				stockEarnings.revenueEstimated,
				stockEarnings.revenueActual,
			]
		);
	};
}
