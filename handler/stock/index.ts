require("dotenv").config();

import mysql from "mysql2";

import Handler from "../Handler";
import extAPIDataProviderStock from "../../external-interfacer/data-provision/data-provider-stock";
import DatabaseStockEarnings from "../../database/DatabaseStockEarnings";
import IStockEarnings from "../../database/row/IStockEarnings";
import DatabaseStock from "../../database/DatabaseStock";
import logger from "../../util/logger";
import { sanitizeSymbolQuery } from "../../util/sanitizer";


type StockReadByCik = {
	refreshed: boolean,
	stock: IStock,
	stockEarnings: IStockEarnings[],
	dBStockWithExSymbolFound: boolean,
}


export default class Stock extends
	Handler
{
	readonly ONE_WEEK_IN_MS: number = 10080 * 60 * 1000;
	readonly LABEL: string = "[StockHandler]";

	private databaseStock: DatabaseStock;
	private databaseStockEarnings: DatabaseStockEarnings;


	constructor(mySQLPool: mysql.Pool)
	{
		super();

		this.databaseStock = new DatabaseStock(mySQLPool);
		this.databaseStockEarnings = new DatabaseStockEarnings(mySQLPool);
	}


	/**
	* Refresh the stock data
	* @notice Utilizes external API
	* @param cik {string}
	* @returns Promise object
	*/
	private refreshStock = async (cik: string): Promise<{ dBStockWithExSymbolFound: boolean }> =>
	{
		// Check if stock with CIK even exists
		const query: IStock[] = await this.databaseStock.getStock({ cik: cik });

		if (!query || query.length == 0)
		{
			throw new Error("⚠️ [refreshStock] No stock found from database for CIK: " + cik);
		}

		// Get the stock profile from external source
		let externalStock: IStock = await extAPIDataProviderStock.getStockProfile({
			cik: cik
		});

		if (!externalStock)
		{
			throw new Error("⚠️ [refreshStock] Nothing returned from external source");
		}

		// Could be possible that the symbol used to belong to another stock that no longer owns it
		const internalStockWithExternalSymbol: IStock[] = await this.databaseStock.getStock({
			symbol: externalStock.symbol
		});

		/**
		* @dev Case: Handle symbol belonging to another stock
		* If the symbol used to belong to another stock (old) and it is not the same stock as the one we are refreshing
		* (new) -> Set the symbol of stock old to its cik (unknown)
		*/
		if (internalStockWithExternalSymbol.length > 0 && internalStockWithExternalSymbol[0].cik !== externalStock.cik)
		{
			await this.databaseStock.markStockSymbolAsItsCik(internalStockWithExternalSymbol[0].cik);

			const externallySearchedStock: IStock = await extAPIDataProviderStock.getStockProfile({
				cik: internalStockWithExternalSymbol[0].cik
			});

			if (externallySearchedStock)
			{
				await this.databaseStock.updateStock(externallySearchedStock);
				await this.databaseStock.updateRefreshedOn(externallySearchedStock);
			}
			else
			{
				logger.warn(
					`No stock found from external source for CIK "${internalStockWithExternalSymbol[0].cik}"`,
					"Marking symbol as its cik"
				);
			}
		}

		// Stock with CIK provided from external source already exists -> Refresh it
		await this.databaseStock.updateStock(externalStock);
		await this.databaseStock.updateRefreshedOn(externalStock);

		return {
			dBStockWithExSymbolFound: internalStockWithExternalSymbol.length > 0,
		};
	};


	/**
	* Create a stock by its symbol
	* @notice Utilizes external API
	* @param symbol
	* @returns
	*/
	public createBySymbol = async (symbol: string): Promise<IStock> =>
	{
		if (!symbol || symbol.trim() === "")
		{
			throw new Error("Invalid symbol provided");
		}

		const BLACK_LISTED_SYMBOLS = process.env.BLACK_LISTED_SYMBOLS?.split(',') ?? [];

		if (BLACK_LISTED_SYMBOLS.includes(symbol.toUpperCase()))
		{
			throw new Error(`${this.LABEL} Symbol ${symbol} is blacklisted`);
		}

		const dBAsset: IStock[] = await this.databaseStock.getStock({ symbol: symbol });

		if (dBAsset.length > 0)
		{
			throw new Error("Stock already exists");
		}

		const stockFromExtAPI: IStock = await extAPIDataProviderStock.getStockProfile({
			symbol: symbol
		});

		if (!stockFromExtAPI)
		{
			throw new Error("Stock profile not found externally");
		}

		logger.info(`${this.LABEL} Creating stock with symbol: ${symbol}`);

		await this.databaseStock.createStock(stockFromExtAPI);

		return stockFromExtAPI;
	};

	/**
	*
	* @param cik
	* @returns
	*/
	public readByCik = async (cik: string): Promise<StockReadByCik> =>
	{
		let response: StockReadByCik = {
			refreshed: false,
			stock: null,
			stockEarnings: [],
			dBStockWithExSymbolFound: false,
		};

		const dBStocks: IStock[] = await this.databaseStock.getStock({ cik: cik });

		if (dBStocks.length == 0)
		{
			throw new Error("Stock not found");
		}

		response.stockEarnings = await this.databaseStockEarnings.getStockEarningsByCik(cik);

		const lastRefresh: number = (new Date(dBStocks[0].refreshed_on)).getTime();

		const now: number = (new Date()).getTime();

		const refreshDue: boolean = now - lastRefresh >= this.ONE_WEEK_IN_MS;

		if (refreshDue)
		{
			const refreshStockResult: { dBStockWithExSymbolFound: boolean; } = await this.refreshStock(dBStocks[0].cik);

			response = {
				...response,
				refreshed: true,
				dBStockWithExSymbolFound: refreshStockResult.dBStockWithExSymbolFound,
			};
		}

		response.stock = (await this.databaseStock.getStock({ cik: cik }))[0];

		return response;
	};

	/**
	* Search stocks by symbol query
	* @param query
	* @returns
	*/
	public search = async (query: string): Promise<IStock[]> =>
	{
		if (!query || query.trim() === "")
		{
			throw new Error("Invalid query provided");
		}

		return this.databaseStock.getStockByLikeSymbol(sanitizeSymbolQuery(query));
	}
}
