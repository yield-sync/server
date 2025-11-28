import Row from "./Row";


export default interface IQueryCryptocurrency extends
	Row
{
	id: number;
	query: string;
	last_updated: Date;
};
