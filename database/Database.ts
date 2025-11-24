import mysql from "mysql2";


export default class Database
{
	protected mySQLPool: mysql.Pool;

	constructor(mysqlPool: mysql.Pool)
	{
		this.mySQLPool = mysqlPool;
	}
}
