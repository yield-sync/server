import Row from "./Row";


export default interface IPortfolioAsset extends
	Row
{
	id: number;
	portfolio_id: number;
	cryptocurrency_id: number;
	stock_cik: string;
	percent_allocation: number;
	created: number;
};
