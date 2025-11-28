import mysql from "mysql2";

import { IDatabase } from "./Database";


export interface IDatabaseStockCandle extends
	IDatabase
{
	getBySymbolStartEnd(symbol: string, start: number, end: number): Promise<any[]>;

	/**
	* @implements IDatabaseStockCandle
	* @param symbol {string} Symbol of stock
	*/
	deleteOldCandlesBySymbol(symbol: string): Promise<void>;
}


export default abstract class DatabaseStockCandle implements
	IDatabase
{
	protected mySQLPool: mysql.Pool;


	constructor(mysqlPool: mysql.Pool)
	{
		this.mySQLPool = mysqlPool;
	}


	/**
	* @implements IDatabase
	* @inheritdoc IDatabase
	* @param args
	*/
	abstract create(...args: any[]): Promise<void>;


	/**
	* @implements IDatabaseStockCandle
	* @inheritdoc IDatabaseStockCandle
	*/
	abstract getBySymbolStartEnd(symbol: string, start: number, end: number): Promise<any[]>;
	/**
	* @implements IDatabaseStockCandle
	* @inheritdoc IDatabaseStockCandle
	*/
	abstract deleteOldCandlesBySymbol(symbol: string): Promise<void>;
}
