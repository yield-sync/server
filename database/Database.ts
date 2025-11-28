import mysql from "mysql2";


export interface IDatabase
{
	create(...args: any[]): Promise<void>;
}


export default abstract class Database implements
	IDatabase
{
	protected mySQLPool: mysql.Pool;


	constructor(mysqlPool: mysql.Pool)
	{
		this.mySQLPool = mysqlPool;
	}


	/**
	* @implements IDatabase
	*/
	abstract create(...args: any[]): Promise<void>;
}
