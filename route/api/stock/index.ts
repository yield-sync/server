import express from "express";
import mysql from "mysql2";

import RouteFunctionsStock from "./RouteFunctionsStock";
import { INTERNAL_SERVER_ERROR, HTTPStatus } from "../../../constants";
import DBHandlerStock from "../../../db-handler/DBHandlerStock";
import DBHandlerStockEarnings from "../../../db-handler/DBHandlerStockEarnings";
import userToken from "../../../middleware/user-token";
import { sanitizeQuery, sanitizeSymbolQuery } from "../../../util/sanitizer";


const ONE_WEEK_IN_MINUTES: number = 10080;
const ONE_WEEK_IN_MS: number = ONE_WEEK_IN_MINUTES * 60 * 100;


export default (mySQLPool: mysql.Pool): express.Router =>
{
	const dBHandlerStock: DBHandlerStock = new DBHandlerStock(mySQLPool);
	const dBHandlerStockEarnings: DBHandlerStockEarnings = new DBHandlerStockEarnings(mySQLPool);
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
			const now: number = (new Date()).getTime();

			let response: StockSearchQuery = {
				refreshed: false,
				stock: null,
				stockEarnings: [],
				dBStockWithExSymbolFound: false,
			};

			try
			{
				const { cik, } = req.params;

				const dBStocks: IStock[] = await dBHandlerStock.getStockByCik(sanitizeQuery(cik));

				if (dBStocks.length == 0)
				{
					res.status(HTTPStatus.OK).json({
						...response,
					});

					return;
				}

				response.stockEarnings = await dBHandlerStockEarnings.getStockEarningsByCik(cik);

				const lastRefresh: number = (new Date(dBStocks[0].refreshed_on)).getTime();

				const updatedOverAWeekAgo: boolean = now - lastRefresh >= ONE_WEEK_IN_MS;

				if (!updatedOverAWeekAgo)
				{
					res.status(HTTPStatus.OK).json({
						...response,
						stock: (await dBHandlerStock.getStockByCik(cik))[0],
					});

					return;
				}

				try
				{
					const { dBStockWithExSymbolFound, } = await routeFunctionsStock.refreshStock(dBStocks[0].cik);

					res.status(HTTPStatus.OK).json({
						...response,
						refreshed: true,
						dBStockWithExSymbolFound,
						stock: (await dBHandlerStock.getStockByCik(cik))[0],
					});

					return;
				}
				catch (error)
				{
					res.status(HTTPStatus.BAD_REQUEST).json({
						message: `Refreshing stock error: ${error.message}`,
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
		* @param cik {string}
		*/
		"/create",
		userToken.userTokenDecode(mySQLPool),
		async (req: express.Request, res: express.Response) =>
		{
			try
			{
				const { cik, } = req.body.load;

				try
				{
					const createdStock = await routeFunctionsStock.createNewStockByCik(cik);

					res.status(HTTPStatus.CREATED).json({
						message: "✅ Created stock",
						createdStock,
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
				const { symbol, } = req.body.load;

				if (!symbol)
				{
					res.status(HTTPStatus.BAD_REQUEST).json({
						message: "❌ No symbol provided",
					});

					return;
				}

				try
				{
					const createdStock = await routeFunctionsStock.createNewStockBySymbol(symbol);

					res.status(HTTPStatus.CREATED).json({
						message: "✅ Created stock",
						createdStock,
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
