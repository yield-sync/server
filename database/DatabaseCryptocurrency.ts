import mysql from "mysql2";

import Database from "./Database";


export default class DatabaseCryptocurrency extends
	Database
{
	constructor(mySQLPool: mysql.Pool)
	{
		super(mySQLPool);
	}


	/**
	* @implements IDatabase
	* @param cryptocurrency
	*/
	override create = async (cryptocurrency: ICryptocurrency): Promise<void> =>
	{
		await this.mySQLPool.promise().query(
			"INSERT INTO cryptocurrency (id, symbol, name, sector, industry) VALUES (?, ?, ?, ?, ?);",
			[
				cryptocurrency.id,
				cryptocurrency.symbol,
				cryptocurrency.name,
				cryptocurrency.sector,
				cryptocurrency.industry,
			]
		);
	};


	public async deleteCryptocurrency(id: string): Promise<ICryptocurrency[]>
	{
		let [
			cryptocurrencies,
		] = await this.mySQLPool.promise().query<ICryptocurrency[]>(
			"DELETE FROM cryptocurrency WHERE id = ?;",
			[
				// Identifier
				id,
			]
		);

		return cryptocurrencies;
	};

	public async getCryptocurrencyById(id: string): Promise<ICryptocurrency[]>
	{
		let [
			cryptocurrency,
		] = await this.mySQLPool.promise().query<ICryptocurrency[]>(
			"SELECT * FROM cryptocurrency WHERE id = ?;",
			[
				// Identifier
				id,
			]
		);

		return cryptocurrency;
	};

	public async getCryptocurrencyBySymbol(symbol: string): Promise<ICryptocurrency[]>
	{
		let [
			cryptocurrencys,
		] = await this.mySQLPool.promise().query<ICryptocurrency[]>(
			"SELECT * FROM cryptocurrency WHERE symbol = ?;",
			[
				// Identifier
				symbol,
			]
		);

		return cryptocurrencys;
	};

	public async getCryptocurrencyByLikeSymbol(symbol: string): Promise<ICryptocurrency[]>
	{
		let [
			cryptocurrencys,
		] = await this.mySQLPool.promise().query<ICryptocurrency[]>(
			"SELECT * FROM cryptocurrency WHERE symbol LIKE ? LIMIT 25;",
			[
				`${symbol}%`,
			]
		);

		return cryptocurrencys;
	};
}
