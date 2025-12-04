require("dotenv").config();

import mysql from "mysql2";
import fetch from "node-fetch";

import Handler from "../Handler";
import config from "../../config";
import TableStock from "../../database/TableStock";
import TableStockEarnings from "../../database/TableStockEarnings";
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


class ExternalRequestError extends Error
{}

class BlackListedError extends Error
{}


export default class StockEarnings extends
	Handler
{
	readonly LABEL: string = "[StockEarningsCollector]";

	private mySQLPool: mysql.Pool;

	private tableStock: TableStock;

	private tableStockEarnings: TableStockEarnings;


	/**
	* @param mySQLPool {mysql.Pool}
	* @param delayedCandles {boolean}
	*/
	constructor(mySQLPool: mysql.Pool)
	{
		super();

		this.mySQLPool = mySQLPool;

		this.tableStock = new TableStock(this.mySQLPool);
		this.tableStockEarnings = new TableStockEarnings(this.mySQLPool);
	}


	private async insertEarningsRow(row: FetchedStockEarnings)
	{
		const BLACK_LISTED_SYMBOLS = process.env.BLACK_LISTED_SYMBOLS?.split(",") ?? [
		];

		if (BLACK_LISTED_SYMBOLS.includes(row.symbol.toUpperCase()))
		{
			throw new BlackListedError(`${this.LABEL} Symbol ${row.symbol} is blacklisted`);
		}

		let stock: IStock[] = await this.tableStock.getStock({
			symbol: row.symbol,
		});

		if (!stock.length)
		{
			logger.info(`${this.LABEL} Skipping: No stock found for symbol ${row.symbol}`);

			const stockFromExtAPI: IStock = await extAPIDataProviderStock.getStockProfile({
				symbol: row.symbol,
			});

			await this.tableStock.createRow(stockFromExtAPI);

			logger.info(`${this.LABEL} Created stock row with symbol ${row.symbol} in the database`);

			stock = await this.tableStock.getStock({
				symbol: row.symbol,
			});
		}

		const stockEarnings: CreateStockEarnings = {
			cik: stock[0].cik,
			date: row.date,
			epsEstimated: row.epsEstimated,
			epsActual: row.epsActual,
			revenueEstimated: row.revenueEstimated,
			revenueActual: row.revenueActual,
		};

		await this.tableStockEarnings.createRow(stockEarnings);
	}

	private async collectEarningsReports()
	{
		async function fetchEarnings(): Promise<FetchedStockEarnings[]>
		{
			const res = await fetch(
				`https://financialmodelingprep.com/stable/earnings-calendar?apikey=${config.api.financialModelingPrep.key}`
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
					if (err instanceof BlackListedError)
					{
						logger.debug(`${this.LABEL} Error inserting earnings for ${row.symbol}:`, err);

						return;
					}
					else if (err instanceof Error && err.message.startsWith("Duplicate entry"))
					{
						logger.error(`${this.LABEL} Error inserting earnings for ${row.symbol}: Duplicate entry`);

						return;
					}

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
		) : 360;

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
