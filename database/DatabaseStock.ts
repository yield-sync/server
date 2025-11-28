type GetStockParameters = {
	cik?: string | null;
	symbol?: string | null
};


import mysql from "mysql2";

import Database from "./Database";

import { sanitizeQuery, sanitizeSymbolQuery } from "../util/sanitizer";


export default class DatabaseStock extends
	Database
{
	constructor(mySQLPool: mysql.Pool)
	{
		super(mySQLPool);
	}


	/**
	* Get stock by CIK
	* @param cik {string}
	* @returns
	*/
	private getStockByCik = async (cik: string): Promise<IStock[]> =>
	{
		cik = sanitizeQuery(cik);

		let [
			stocks,
		] = await this.mySQLPool.promise().query<IStock[]>(
			"SELECT * FROM stock WHERE cik = ?;",
			[
				// Identifier
				cik,
			]
		);

		return stocks;
	};

	/**
	* Get stock by symbol
	* @param symbol {string}
	* @returns
	*/
	private getStockBySymbol = async (symbol: string): Promise<IStock[]> =>
	{
		symbol = sanitizeSymbolQuery(symbol);

		let [
			stocks,
		] = await this.mySQLPool.promise().query<IStock[]>(
			"SELECT * FROM stock WHERE symbol = ?;",
			[
				// Identifier
				symbol,
			]
		);

		return stocks;
	};


	/**
	* @implements IDatabase
	* @param stock {IStock}
	*/
	override create = async (stock: IStock): Promise<void> =>
	{
		await this.mySQLPool.promise().query(
			`
				INSERT INTO
					stock
				(
					cik,
					symbol,
					exchange,
					industry,
					name,
					sector,
					address,
					ceo,
					city,
					country,
					description,
					full_time_employees,
					ipo_date,
					is_etf,
					phone,
					price_on_refresh,
					state,
					website,
					zip,
					share_class_shares_outstanding,
					weighted_shares_outstanding,
					refreshed_on
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
			`,
			[

				stock.cik,
				stock.symbol.toUpperCase(),
				stock.exchange.toLowerCase(),
				stock.industry,
				stock.name,
				stock.sector,
				stock.address,
				stock.ceo,
				stock.city,
				stock.country,
				stock.description,
				stock.fullTimeEmployees,
				stock.ipoDate,
				stock.isEtf,
				stock.phone,
				stock.price_on_refresh,
				stock.state,
				stock.website,
				stock.zip,
				stock.share_class_shares_outstanding || 0,
				stock.weighted_shares_outstanding || 0,
				new Date(),
			]
		);
	};

	public deleteStock = async (cik: string): Promise<IStock[]> =>
	{
		let [
			stocks,
		] = await this.mySQLPool.promise().query<IStock[]>(
			"DELETE FROM stock WHERE cik = ?;",
			[
				// Identifier
				cik,
			]
		);

		return stocks;
	};

	public getStock = async ({ cik = null, symbol = null }: GetStockParameters): Promise<IStock[]> =>
	{
		if (cik)
		{
			return await this.getStockByCik(cik);
		}
		else if (symbol)
		{
			return await this.getStockBySymbol(symbol);
		}
		else
		{
			throw new Error("No CIK or symbol provided");
		}
	};

	public getStockByLikeSymbol = async (symbol: string): Promise<IStock[]> =>
	{
		let [
			stocks,
		] = await this.mySQLPool.promise().query<IStock[]>(
			"SELECT * FROM stock WHERE symbol LIKE ? LIMIT 25;",
			[
				`${symbol}%`,
			]
		);

		return stocks;
	};

	public updateStock = async (stock: IStock) =>
	{
		await this.mySQLPool.promise().query(
			`
				UPDATE
					stock
				SET
					symbol = ?,
					exchange = ?,
					industry = ?,
					name = ?,
					sector = ?,
					address = ?,
					ceo = ?,
					city = ?,
					country = ?,
					full_time_employees = ?,
					ipo_date = ?,
					is_etf = ?,
					phone = ?,
					price_on_refresh = ?,
					state = ?,
					website = ?,
					zip = ?,
					description = ?
				WHERE
					cik = ?
				;
			`,
			[
				stock.symbol.toUpperCase(),
				stock.exchange.toLowerCase(),
				stock.industry,
				stock.name,
				stock.sector,
				stock.address,
				stock.ceo,
				stock.city,
				stock.country,
				stock.fullTimeEmployees,
				stock.ipoDate,
				stock.isEtf,
				stock.phone,
				stock.price_on_refresh,
				stock.state,
				stock.website,
				stock.zip,
				stock.description,
				// Identifier
				stock.cik,
			]
		);
	};

	public updateRefreshedOn = async (stock: IStock) =>
	{
		await this.mySQLPool.promise().query(
			"UPDATE stock SET refreshed_on = ? WHERE cik = ?;",
			[
				new Date(),
				// Identifier
				stock.cik,
			]
		);
	};

	public markStockSymbolAsItsCik = async (cik: string) =>
	{
		await this.mySQLPool.promise().query(
			"UPDATE stock SET symbol = ? WHERE cik = ?;",
			[
				cik,
				// Identifier
				cik,
			]
		);
	};
}
