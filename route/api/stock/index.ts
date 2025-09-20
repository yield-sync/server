type RefreshStockResult = {
	dBStockWithExSymbolFound: boolean,
};

import express from "express";
import mysql from "mysql2";

import { INTERNAL_SERVER_ERROR, HTTPStatus } from "../../../constants";
import DBHandlerStockFinancials from "../../../db-handler/DBHandlerStockFinancials";
import DBHandlerStock from "../../../db-handler/DBHandlerStock";
import DBHandlerStockEarnings from "../../../db-handler/DBHandlerStockEarnings";
import extAPIDataProviderStock from "../../../external-api/data-provider-stock";
import userToken from "../../../middleware/user-token";
import { sanitizeSymbolQuery } from "../../../util/sanitizer";


const ONE_WEEK_IN_MS: number = 10080 * 60 * 1000;


/**
* Refresh the stock data
* @notice Utilizes external API
* @param cik {string}
* @returns Promise object
*/
const refreshStock = async (dBHandlerStock: DBHandlerStock, cik: string): Promise<RefreshStockResult> =>
{
	// Check if stock with CIK even exists
	const query: IStock[] = await dBHandlerStock.getStock({ cik: cik });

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
	const internalStockWithExternalSymbol: IStock[] = await dBHandlerStock.getStock({
		symbol: externalStock.symbol
	});

	/**
	* @dev Case: Handle symbol belonging to another stock
	* If the symbol used to belong to another stock (old) and it is not the same stock as the one we are refreshing
	* (new) -> Set the symbol of stock old to its cik (unknown)
	*/
	if (internalStockWithExternalSymbol.length > 0 && internalStockWithExternalSymbol[0].cik !== externalStock.cik)
	{
		await dBHandlerStock.markStockSymbolAsItsCik(internalStockWithExternalSymbol[0].cik);

		const externallySearchedStock: IStock = await extAPIDataProviderStock.getStockProfile({
			cik: internalStockWithExternalSymbol[0].cik
		});

		if (externallySearchedStock)
		{
			await dBHandlerStock.updateStock(externallySearchedStock);
			await dBHandlerStock.updateRefreshedOn(externallySearchedStock);
		}
		else
		{
			console.warn(
				"⚠️ No stock found from external source for CIK \"",
				internalStockWithExternalSymbol[0].cik,
				"\", Marking symbol as its cik"
			);
		}
	}

	// Stock with CIK provided from external source already exists -> Refresh it
	await dBHandlerStock.updateStock(externalStock);
	await dBHandlerStock.updateRefreshedOn(externalStock);

	return {
		dBStockWithExSymbolFound: internalStockWithExternalSymbol.length > 0,
	};
};

/**
* Refresh stock financials
* @param cik {string}
* @returns Promise<void>
*/
const refreshStockFinancials = async (dBHandlerStockFinancials: DBHandlerStockFinancials, cik: string): Promise<void> =>
{
	const financials = await extAPIDataProviderStock.getStockFinancialsByCik(cik);

	if (!financials || financials.length == 0)
	{
		console.warn("⚠️ No financials found from external source");

		return;
	}

	for (const financialReport of financials)
	{
		try
		{
		}
		catch (error)
		{
			console.warn("⚠️ Could not create stock financial report: ", error.message);
		}
	}
};


export default (mySQLPool: mysql.Pool): express.Router =>
{
	const dBHandlerStock: DBHandlerStock = new DBHandlerStock(mySQLPool);
	const dBHandlerStockEarnings: DBHandlerStockEarnings = new DBHandlerStockEarnings(mySQLPool);

	return express.Router().get(
		/**
		* @desc Get asset profile
		* @param id {string}
		*/
		"/read/:cik",
		userToken.userTokenDecode(mySQLPool),
		async (req: express.Request, res: express.Response) =>
		{
			let response: StockSearchQuery = {
				refreshed: false,
				stock: null,
				stockEarnings: [],
				dBStockWithExSymbolFound: false,
			};

			try
			{
				const { cik, } = req.params;

				const dBStocks: IStock[] = await dBHandlerStock.getStock({ cik: cik });

				if (dBStocks.length == 0)
				{
					res.status(HTTPStatus.OK).json(response);

					return;
				}

				response.stockEarnings = await dBHandlerStockEarnings.getStockEarningsByCik(cik);

				const lastRefresh: number = (new Date(dBStocks[0].refreshed_on)).getTime();

				const now: number = (new Date()).getTime();

				const refreshDue: boolean = now - lastRefresh >= ONE_WEEK_IN_MS;

				if (refreshDue)
				{
					let refreshStockResult: RefreshStockResult;

					try
					{
						refreshStockResult = await refreshStock(dBHandlerStock, dBStocks[0].cik);
					}
					catch (error)
					{
						res.status(HTTPStatus.BAD_REQUEST).json({
							message: `Refreshing stock error: ${error.message}`,
						});

						return;
					}

					try
					{
						await refreshStockFinancials(null, cik);
					}
					catch (error)
					{
						res.status(HTTPStatus.BAD_REQUEST).json({
							message: `Refreshing stock financials error: ${error.message}`,
						});

						return;
					}

					response = {
						...response,
						refreshed: true,
						dBStockWithExSymbolFound: refreshStockResult.dBStockWithExSymbolFound,
					};
				}

				res.status(HTTPStatus.OK).json({
					...response,
					stock: (await dBHandlerStock.getStock({ cik: cik }))[0],
				});

				return;
			}
			catch (error: Error | any)
			{
				if (error instanceof Error)
				{
					res.status(HTTPStatus.INTERNAL_SERVER_ERROR).json({
						message: `${INTERNAL_SERVER_ERROR}: ${error.message}`,
					});

					return;
				}

				res.status(HTTPStatus.INTERNAL_SERVER_ERROR).json({
					message: `${INTERNAL_SERVER_ERROR}: Unknown error`,
				});
			}
		}
	).get(
		/**
		* @desc Search for a stock in the internal DB
		* @param query {string} to search for
		*/
		"/search/:query",
		userToken.userTokenDecode(mySQLPool),
		async (req: express.Request, res: express.Response) =>
		{
			let response: {
				stocks: IStock[]
			} = {
				stocks: [
				],
			};

			try
			{
				const { query, } = req.params;

				let searchResults = await dBHandlerStock.getStockByLikeSymbol(sanitizeSymbolQuery(query));

				res.status(HTTPStatus.ACCEPTED).json({
					...response,
					stocks: searchResults,
				});
			}
			catch (error: Error | any)
			{
				if (error instanceof Error)
				{
					res.status(HTTPStatus.INTERNAL_SERVER_ERROR).json({
						message: `${INTERNAL_SERVER_ERROR}: ${error.message}`,
					});

					return;
				}

				res.status(HTTPStatus.INTERNAL_SERVER_ERROR).json({
					message: `${INTERNAL_SERVER_ERROR}: Unknown error`,
				});
			}
		}
	).post(
		/**
		* @desc Create stock
		* @notice EXTERNAL source utilized
		* @route POST /api/stock/create
		* @param symbol {string}
		*/
		"/create-by-symbol",
		userToken.userTokenDecode(mySQLPool),
		async (req: express.Request, res: express.Response) =>
		{
			try
			{
				if (!req.body.load.symbol)
				{
					res.status(HTTPStatus.BAD_REQUEST).json({
						message: "❌ No symbol provided",
					});

					return;
				}

				try
				{
					const dBAsset: IStock[] = await dBHandlerStock.getStock({ symbol: req.body.load.symbol });

					if (dBAsset.length > 0)
					{
						throw new Error("Stock already exists");
					}

					const stockFromExtAPI: IStock = await extAPIDataProviderStock.getStockProfile({
						symbol: req.body.load.symbol
					});

					await dBHandlerStock.createStock(stockFromExtAPI);

					res.status(HTTPStatus.CREATED).json({
						message: "✅ Created stock",
						createdStock: stockFromExtAPI,
					});
				}
				catch (error)
				{
					res.status(HTTPStatus.BAD_REQUEST).json({
						message: error.message,
					});

					return;
				}
			}
			catch (error: Error | any)
			{
				if (error instanceof Error)
				{
					res.status(HTTPStatus.INTERNAL_SERVER_ERROR).json({
						message: `${INTERNAL_SERVER_ERROR}: ${error.message}`,
					});

					return;
				}

				res.status(HTTPStatus.INTERNAL_SERVER_ERROR).json({
					message: `${INTERNAL_SERVER_ERROR}: Unknown error`,
				});
			}
		}
	);
};
