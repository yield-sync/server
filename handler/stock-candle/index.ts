require("dotenv").config();

import mysql from "mysql2";

import StockCandleGeneratorDerivatives from "./stock-candle-generator-derivatives";
import StockCandleGeneratorMinute from "./stock-candle-generator-minute";

import Handler from "../Handler";
import logger from "../../util/logger";

import { SUPPORTED_INTERVALS } from "./constants";


class StockCandleGeneratorMinuteError extends
	Error
{}

class StockCandleGeneratorDerivativesError extends
	Error
{}


export default class StockCandleGenerator extends
	Handler
{
	readonly LABEL: string = "[StockCandleGenerator]";

	private mySQLPool: mysql.Pool;

	private delayedCandles: boolean;


	/**
	* @param mySQLPool {mysql.Pool}
	* @param delayedCandles {boolean}
	*/
	constructor(mySQLPool: mysql.Pool, delayedCandles: boolean = true)
	{
		super();

		this.mySQLPool = mySQLPool;
		this.delayedCandles = delayedCandles;
	}


	public async generate(): Promise<void>
	{
		// Intentionally left blank
		if (process.env.ENABLE_CANDLE_GENERATOR !== "true")
		{
			logger.info(`🔴 ${this.LABEL} Disabled via configuration`);
			return;
		}

		logger.info(`🟢 ${this.LABEL} Running`);

		new StockCandleGeneratorMinute(this.mySQLPool, this.delayedCandles).main().catch((err) =>
		{
			throw new StockCandleGeneratorMinuteError(`❌ Error: ${err}`);
		});

		for (const interval of SUPPORTED_INTERVALS)
		{
			new StockCandleGeneratorDerivatives(this.mySQLPool, interval, this.delayedCandles).createCandlesRecursively(
			).catch(
				(err) =>
				{
					throw new StockCandleGeneratorDerivativesError(`❌ Error (Derivative = ${interval}): ${err}`);
				}
			);
		}
	}
}
