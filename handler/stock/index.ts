import mysql from "mysql2";

import Handler from "../Handler";
import extAPIDataProviderStock from "../../external-interfacer/data-provision/data-provider-stock";
import DatabaseStock from "../../database/DatabaseStock";
import logger from "../../util/logger";


export default class Stock extends
	Handler
{
	private databaseStock: DatabaseStock;


	constructor(mySQLPool: mysql.Pool)
	{
		super();

		this.databaseStock = new DatabaseStock(mySQLPool);
	}


	/**
	* Refresh the stock data
	* @notice Utilizes external API
	* @param cik {string}
	* @returns Promise object
	*/
	public refreshStock = async (cik: string): Promise<{ dBStockWithExSymbolFound: boolean }> =>
	{
		// Check if stock with CIK even exists
		const query: IStock[] = await this.databaseStock.getStock({ cik: cik });

		if (!query || query.length == 0)
		{
			throw new Error("⚠️ No stock found from database for CIK: " + cik);
		}

		// Get the stock profile from external source
		let externalStock: IStock = await extAPIDataProviderStock.getStockProfile({
			cik: cik
		});

		if (!externalStock)
		{
			throw new Error("⚠️ Nothing returned from external source");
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
}
