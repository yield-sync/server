import mysql from "mysql2";

import Table from "./Table";


export default class TableQueryCryptocurrency extends
	Table
{
	constructor(mySQLPool: mysql.Pool)
	{
		super(mySQLPool);
	}

	/**
	* @implements Database
	* @param query
	*/
	override createRow = async (query): Promise<void> =>
	{
		await this.mySQLPool.promise().query<IQueryCryptocurrency[]>(
			"INSERT INTO query_cryptocurrency (query, last_updated) VALUES (?, ?);",
			[
				query,
				new Date(),
			]
		);
	};


	public updatedNow = async (query) =>
	{
		await this.mySQLPool.promise().query(
			"UPDATE query_cryptocurrency SET last_updated = ? WHERE query = ?;",
			[
				new Date(),
				// Identifier
				query,
			]
		);
	};

	public getByQuery = async (query: string): Promise<IQueryCryptocurrency[]> =>
	{
		let [
			queryCryptocurrency,
		] = await this.mySQLPool.promise().query<IQueryCryptocurrency[]>(
			"SELECT * FROM query_cryptocurrency WHERE query = ?;",
			[
				// Identifier
				query,
			]
		);

		return queryCryptocurrency;
	};
}
