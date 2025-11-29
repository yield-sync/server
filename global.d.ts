import { FieldPacket } from "mysql2";

import _ICryptocurrency from "./database/row/ICryptocurrency";
import _IQueryCryptocurrency from "./database/row/IQueryCryptocurrency";
import _IPortfolio from "./database/row/IPortfolio";
import _IPortfolioAsset from "./database/row/IPortfolioAsset";
import _IRecovery from "./database/row/IRecovery";
import _ISector from "./database/row/ISector";
import _IStock from "./database/row/IStock";
import _IStockCandle1m from "./database/row/IStockCandle1m";
import _IStockEarnings from "./database/row/IStockEarnings";
import _IUser from "./database/row/IUser";
import _IVerification from "./database/row/IVerification";


declare global
{
	type Milliseconds = number;

	// Wrapper Types
	type FieldPacket = FieldPacket;

	const ONE_WEEK_IN_MINUTES: number = 10080;
	const ONE_WEEK_IN_MS: Milliseconds = ONE_WEEK_IN_MINUTES * 60 * 100;
	const MS_15_MINUTES: Milliseconds = 15 * 60 * 1000;

	// Types
	type Load = object;
	type MySQLQueryResult = [QueryResult, FieldPacket[]];

	// Interfaces
	interface ICryptocurrency extends _ICryptocurrency {}
	interface IQueryCryptocurrency extends _IQueryCryptocurrency {}
	interface IPortfolio extends _IPortfolio {}
	interface IPortfolioAsset extends _IPortfolioAsset {}
	interface IRecovery extends _IRecovery {}
	interface ISector extends _ISector {}
	interface IStock extends _IStock {}
	interface IStockCandle1m extends _IStockCandle1m {}
	interface IStockEarnings extends _IStockEarnings {}
	interface IUser extends _IUser {}
	interface IVerification extends _IVerification {}

	// Classes
	class ExternalRequestException extends Error
	{}
	class InvalidParametersException extends Error
	{}

	declare namespace Express {
		export interface Request {
			userDecoded?: {
				id: number;
				email: string;
				admin: Buffer;
				verified: Buffer;
				[key: string]: any;
			};
		}
	}
}
