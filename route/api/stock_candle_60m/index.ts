import express from "express";
import mysql from "mysql2";

import userToken from "../../../middleware/user-token";

import { INTERNAL_SERVER_ERROR, HTTPStatus } from "../../../constants";
import DatabaseStockCandle60m from "../../../database/DatabaseStockCandle60m";
import { sanitizeSymbolQuery } from "../../../util/sanitizer";


export default (mySQLPool: mysql.Pool): express.Router =>
{
	const databaseStockCandle3m: DatabaseStockCandle60m = new DatabaseStockCandle60m(mySQLPool);

	return express.Router().get(
		/**
		* @route GET /api/stock_candle_1m/read/:symbol
		* @description Get 1 minute candles for a stock by its symbol
		* @access Public
		* @param symbol {string} - The stock symbol to fetch candles for
		*/
		"/read/:symbol",
		userToken.userTokenDecode(mySQLPool),
		async (req: express.Request, res: express.Response) =>
		{
			let response: ResponseStockCandle1m = {
			};

			try
			{
				const { symbol, } = req.params;

				const sanitizedSymbol = sanitizeSymbolQuery(symbol);

				const candles = await databaseStockCandle3m.getStockCandle60mBySymbol(sanitizedSymbol);

				response = {
					...response,
					candles,
				};

				res.status(HTTPStatus.OK).json(response);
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
