import { RowDataPacket } from "mysql2";


export default interface IStockEarnings extends
	RowDataPacket
{
	cik: string;
	report_date: string;
	eps_expected: string;
	eps_actual: string;
	revenue_expected: string;
	revenue_actual: string;
};

export type CreateStockEarningsRow = {
	cik: string,
	date: string,
	epsEstimated: string,
	epsActual: string,
	revenueEstimated: string,
	revenueActual: string,
};
