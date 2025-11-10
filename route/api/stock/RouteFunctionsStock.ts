import mysql from "mysql2";

import extAPIDataProviderStock from "../../../external-api/data-provider-stock";
import DBHandlerStock from "../../../db-handler/DBHandlerStock";
import logger from "../../../util/logger";


export default class RouteFunctionsStock
{
	private dBHandlerStock: DBHandlerStock;


	constructor(mySQLPool: mysql.Pool)
	{
		this.dBHandlerStock = new DBHandlerStock(mySQLPool);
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
		const query: IStock[] = await this.dBHandlerStock.getStock({ cik: cik });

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
		const internalStockWithExternalSymbol: IStock[] = await this.dBHandlerStock.getStock({
			symbol: externalStock.symbol
		});

		/**
		* @dev Case: Handle symbol belonging to another stock
		* If the symbol used to belong to another stock (old) and it is not the same stock as the one we are refreshing
		* (new) -> Set the symbol of stock old to its cik (unknown)
		*/
		if (internalStockWithExternalSymbol.length > 0 && internalStockWithExternalSymbol[0].cik !== externalStock.cik)
		{
			await this.dBHandlerStock.markStockSymbolAsItsCik(internalStockWithExternalSymbol[0].cik);

			const externallySearchedStock: IStock = await extAPIDataProviderStock.getStockProfile({
				cik: internalStockWithExternalSymbol[0].cik
			});

			if (externallySearchedStock)
			{
				await this.dBHandlerStock.updateStock(externallySearchedStock);
				await this.dBHandlerStock.updateRefreshedOn(externallySearchedStock);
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
		await this.dBHandlerStock.updateStock(externalStock);
		await this.dBHandlerStock.updateRefreshedOn(externalStock);

		return {
			dBStockWithExSymbolFound: internalStockWithExternalSymbol.length > 0,
		};
	};
}
