import Row from "./Row";


export default interface IStockEarnings extends
	Row
{
	cik: string;
	report_date: string;
	eps_expected: string;
	eps_actual: string;
	revenue_expected: string;
	revenue_actual: string;
};

export type CreateStockEarnings = {
	cik: string,
	date: string,
	epsEstimated: string,
	epsActual: string,
	revenueEstimated: string,
	revenueActual: string,
};
