import mysql from "mysql2";


export default abstract class Database
{
	protected mySQLPool: mysql.Pool;


	constructor(mysqlPool: mysql.Pool)
	{
		this.mySQLPool = mysqlPool;
	}


	/**
	* @implements Database
	*/
	abstract create(...args: any[]): Promise<void>;
}
