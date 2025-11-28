import mysql from "mysql2";

import DatabaseStockCandle1m from "../../database/DatabaseStockCandle1m";
import DatabaseStockCandle3m from "../../database/DatabaseStockCandle3m";
import DatabaseStockCandle5m from "../../database/DatabaseStockCandle5m";
import DatabaseStockCandle15m from "../../database/DatabaseStockCandle15m";
import DatabaseStockCandle60m from "../../database/DatabaseStockCandle60m";
import DatabaseStockCandle1440m from "../../database/DatabaseStockCandle1440m";

import { IDatabaseStockCandle } from "../../database/DatabaseStockCandle";


export type SupportedCandleInterval = 3 | 5 | 15 | 60 | 1440;

export const SUPPORTED_INTERVALS: SupportedCandleInterval[] = [
	3,
	5,
	15,
	60,
	1440,
];

export const SUPPORTED_CANDLE_INTERVAL_QUERIES: Record<SupportedCandleInterval, {
	DatabaseStockCandle: new (mySQLPool: mysql.Pool) => IDatabaseStockCandle,
	SourceDatabaseStockCandle: new (mySQLPool: mysql.Pool) => IDatabaseStockCandle,
}> = {
	3: {
		DatabaseStockCandle: DatabaseStockCandle3m,
		SourceDatabaseStockCandle: DatabaseStockCandle1m,
	},
	5: {
		DatabaseStockCandle: DatabaseStockCandle5m,
		SourceDatabaseStockCandle: DatabaseStockCandle1m,
	},
	15: {
		DatabaseStockCandle: DatabaseStockCandle15m,
		SourceDatabaseStockCandle: DatabaseStockCandle5m,
	},
	60: {
		DatabaseStockCandle: DatabaseStockCandle60m,
		SourceDatabaseStockCandle: DatabaseStockCandle15m,
	},
	1440: {
		DatabaseStockCandle: DatabaseStockCandle1440m,
		SourceDatabaseStockCandle: DatabaseStockCandle60m,
	}
};
