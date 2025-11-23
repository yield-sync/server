import express from "express";
import mysql from "mysql2";

import RouteFunctionsStock from "./RouteFunctionsStock";
import { INTERNAL_SERVER_ERROR, HTTPStatus } from "../../../constants";
import DatabaseStock from "../../../database/DatabaseStock";
import DatabaseStockEarnings from "../../../database/DatabaseStockEarnings";
import extAPIDataProviderStock from "../../../external-interfacer/data-provision/data-provider-stock";
import userToken from "../../../middleware/user-token";
import { sanitizeSymbolQuery } from "../../../util/sanitizer";


const ONE_WEEK_IN_MS: number = 10080 * 60 * 1000;


export default (mySQLPool: mysql.Pool): express.Router =>
{
	const databaseStock: DatabaseStock = new DatabaseStock(mySQLPool);
	const databaseStockEarnings: DatabaseStockEarnings = new DatabaseStockEarnings(mySQLPool);
	const routeFunctionsStock: RouteFunctionsStock = new RouteFunctionsStock(mySQLPool);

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

				const dBStocks: IStock[] = await databaseStock.getStock({ cik: cik });

				if (dBStocks.length == 0)
				{
					res.status(HTTPStatus.OK).json(response);

					return;
				}

				response.stockEarnings = await databaseStockEarnings.getStockEarningsByCik(cik);

				const lastRefresh: number = (new Date(dBStocks[0].refreshed_on)).getTime();

				const now: number = (new Date()).getTime();

				const refreshDue: boolean = now - lastRefresh >= ONE_WEEK_IN_MS;

				if (refreshDue)
				{
					let refreshStockResult: { dBStockWithExSymbolFound: boolean;};

					try
					{
						refreshStockResult = await routeFunctionsStock.refreshStock(dBStocks[0].cik);
					}
					catch (error)
					{
						res.status(HTTPStatus.BAD_REQUEST).json({
							message: `Refreshing stock error: ${error.message}`,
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
					stock: (await databaseStock.getStock({ cik: cik }))[0],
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

				let searchResults = await databaseStock.getStockByLikeSymbol(sanitizeSymbolQuery(query));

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
					const dBAsset: IStock[] = await databaseStock.getStock({ symbol: req.body.load.symbol });

					if (dBAsset.length > 0)
					{
						throw new Error("Stock already exists");
					}

					const stockFromExtAPI: IStock = await extAPIDataProviderStock.getStockProfile({
						symbol: req.body.load.symbol
					});

					await databaseStock.createStock(stockFromExtAPI);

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
