import Row from "./Row";


export default interface ICryptocurrency extends
	Row
{
	id: string;
	name: string;
	symbol: string;
	sector: string;
	industry: string;
};
