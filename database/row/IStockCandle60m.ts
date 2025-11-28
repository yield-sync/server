import Row from "./Row";


export default interface IStockCandle60m extends
	Row
{
	id: string;
	symbol: string;
	open: string;
	close: string;
	high: string;
	low: string;
	volume: string;
	start: string;
	end: string;
};

export type CreateStockCandle60m = {
	symbol: string;
	open: number;
	close: number;
	high: number;
	low: number;
	volume: number;
	unix_ms_start: number;
	unix_ms_end: number;
};
