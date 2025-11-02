class StockCandleGeneratorMinuteError extends
	Error
{}

class StockCandleGeneratorDerivativesError extends
	Error
{}


require("dotenv").config();


import mysql from "mysql2";

import StockCandleGeneratorDerivatives from "./stock-candle-generator-derivatives";
import StockCandleGeneratorMinute from "./stock-candle-generator-minute";

import { SUPPORTED_INTERVALS } from "./constants";


const LABEL: string = `[stock-candle-generator]`;


export default async (mySQLPool: mysql.Pool, delayedCandles: boolean = true) =>
{
	if (process.env.ENABLE_CANDLE_GENERATOR !== "true")
	{
		console.log(`🔴 ${LABEL} Disabled via configuration`);
		return;
	}

	console.log(`🟢 ${LABEL} Running`);

	StockCandleGeneratorMinute(mySQLPool, delayedCandles).catch((err) =>
	{
		throw new StockCandleGeneratorMinuteError(`❌ Error: ${err}`);
	});

	for (const interval of SUPPORTED_INTERVALS)
	{
		StockCandleGeneratorDerivatives(mySQLPool, interval, delayedCandles).catch((err) =>
		{
			throw new StockCandleGeneratorDerivativesError(`❌ Error (Derivative = ${interval}): ${err}`);
		});
	}
};
