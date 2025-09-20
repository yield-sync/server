import mysql from "mysql2";

import { sanitizeQuery, sanitizeSymbolQuery } from "../util/sanitizer";


export default class DBHandlerStockFinancials
{
	private mySQLPool: mysql.Pool;


	constructor(mySQLPool: mysql.Pool)
	{
		this.mySQLPool = mySQLPool;
	}
}
