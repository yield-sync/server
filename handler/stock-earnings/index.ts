require("dotenv").config();

import mysql from "mysql2";
import fetch from "node-fetch";

import Handler from "../Handler";
import config from "../../config";
import DatabaseStock from "../../database/DatabaseStock";
import DatabaseStockEarnings from "../../database/DatabaseStockEarnings";
import extAPIDataProviderStock from "../../external-interfacer/data-provision/data-provider-stock";
import logger from "../../util/logger";

import { CreateStockEarnings } from "../../database/row/IStockEarnings";


type FetchedStockEarnings = {
	/**
	* @notice Example response format:
		{
			symbol: 'NVDA',
			date: '2025-05-28',
			epsActual: 0.81,
			epsEstimated: 0.737,
			revenueActual: 44062000000,
			revenueEstimated: 43334160366,
			lastUpdated: '2025-08-22'
		}
	*/
	symbol: string,
	date: string,
	epsActual: number,
	epsEstimated: number,
	revenueActual: number,
	revenueEstimated: number,
	lastUpdated: string,
};


class ExternalRequestError extends Error {}


export default class StockEarnings extends
	Handler
{
	readonly FMP_API_KEY: string = config.api.financialModelingPrep.key;
	readonly LABEL: string = "[StockEarningsCollector]";

	private mySQLPool: mysql.Pool;
	private databaseStock: DatabaseStock;
	private databaseStockEarnings: DatabaseStockEarnings;


	/**
	* @param mySQLPool {mysql.Pool}
	* @param delayedCandles {boolean}
	*/
	constructor(mySQLPool: mysql.Pool)
	{
		super();

		this.mySQLPool = mySQLPool;

		this.databaseStock = new DatabaseStock(this.mySQLPool);
		this.databaseStockEarnings = new DatabaseStockEarnings(this.mySQLPool);
	}


	private async insertEarningsRow(row: FetchedStockEarnings)
	{
		const BLACK_LISTED_SYMBOLS = process.env.BLACK_LISTED_SYMBOLS?.split(',') ?? [];

		if (BLACK_LISTED_SYMBOLS.includes(row.symbol.toUpperCase()))
		{
			throw new Error(`${this.LABEL} Symbol ${row.symbol} is blacklisted`);
		}

		let stock: IStock[] = await this.databaseStock.getStock({ symbol: row.symbol });

		if (!stock.length)
		{
			logger.info(`${this.LABEL} Skipping: No stock found for symbol ${row.symbol}`);

			const stockFromExtAPI: IStock = await extAPIDataProviderStock.getStockProfile({
				symbol: row.symbol
			});

			await this.databaseStock.createStock(stockFromExtAPI);

			logger.info(`${this.LABEL} Created stock row with symbol ${row.symbol} in the database`);

			stock = await this.databaseStock.getStock({ symbol: row.symbol });
		}

		const stockEarnings: CreateStockEarnings = {
			cik: stock[0].cik,
			date: row.date,
			epsEstimated: row.epsEstimated,
			epsActual: row.epsActual,
			revenueEstimated: row.revenueEstimated,
			revenueActual: row.revenueActual,
		};

		await this.databaseStockEarnings.createStockEarnings(stockEarnings);
	}

	private async collectEarningsReports()
	{
		async function fetchEarnings(): Promise<FetchedStockEarnings[]>
		{
			const res = await fetch(
				`https://financialmodelingprep.com/stable/earnings-calendar?apikey=${this.FMP_API_KEY}`
			);

			if (!res.ok)
			{
				throw new ExternalRequestError(`${this.LABEL} FMP API error: ${res.statusText}`);
			}

			return res.json();
		}

		try
		{
			const data: FetchedStockEarnings[] = await fetchEarnings();

			if (!Array.isArray(data))
			{
				logger.error(`${this.LABEL} Unexpected earnings API response:`, data);

				return;
			}

			for (const row of data)
			{
				try
				{
					await this.insertEarningsRow(row);
				}
				catch (err)
				{
					logger.error(`${this.LABEL} Error inserting earnings for ${row.symbol}:`, err);
				}
			}

			logger.debug(`✅ ${this.LABEL} Processed ${data.length} earnings records`);
		}
		catch (err)
		{
			logger.error(`${this.LABEL} Error collecting earnings reports:`, err);
		}
	}

	public async collect(): Promise<void>
	{
		if (process.env.ENABLE_STOCK_EARNINGS_RECORDER !== "true")
		{
			logger.info(`🔴 ${this.LABEL} Disabled via configuration`);
			return;
		}

		const intervalMinutes = process.env.STOCK_EARNINGS_RECORDER_INTERVAL ? Number(
			process.env.STOCK_EARNINGS_RECORDER_INTERVAL
		) : 360

		const intervalMs = intervalMinutes * 60 * 1000;

		setTimeout(
			async () =>
			{
				await this.collectEarningsReports();

				setInterval(
					async () =>
					{
						return await this.collectEarningsReports();
					},
					intervalMs
				);

			},
			intervalMs
		);

		logger.info(
			`🟢 ${this.LABEL} Starting 1st run in ${intervalMinutes} minutes, then every ${intervalMinutes} minutes..`
		);
	}
}
