import express from "express";
import mysql from "mysql2";

import HandlerStock from "../../../handler/stock";
import userToken from "../../../middleware/user-token";

import { INTERNAL_SERVER_ERROR, HTTPStatus } from "../../../constants";
import { sanitizeSymbolQuery } from "../../../util/sanitizer";


export default (mySQLPool: mysql.Pool): express.Router =>
{
	const handlerStock: HandlerStock = new HandlerStock(mySQLPool);


	return express.Router().get(
		/**
		* @desc Get asset profile
		* @param id {string}
		*/
		"/read/:cik",
		userToken.userTokenDecode(mySQLPool),
		async (req: express.Request, res: express.Response) =>
		{
			if (!req.params.cik)
			{
				res.status(HTTPStatus.BAD_REQUEST).json({
					message: "❌ No cik provided",
				});

				return;
			}

			try
			{
				res.status(HTTPStatus.OK).json(await handlerStock.readByCik(req.params.cik));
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
			if (!req.params.query)
			{
				res.status(HTTPStatus.BAD_REQUEST).json({
					message: "❌ No query provided",
				});

				return;
			}

			try
			{
				res.status(HTTPStatus.ACCEPTED).json({
					stocks: await handlerStock.search(sanitizeSymbolQuery(req.params.query)),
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
			if (!req.body.load)
			{
				res.status(HTTPStatus.BAD_REQUEST).json({
					message: "❌ No load provided",
				});

				return;
			}

			if (!req.body.load.symbol)
			{
				res.status(HTTPStatus.BAD_REQUEST).json({
					message: "❌ No symbol provided",
				});

				return;
			}

			try
			{
				try
				{
					const stockFromExtAPI: IStock = await handlerStock.createBySymbol(req.body.load.symbol);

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
