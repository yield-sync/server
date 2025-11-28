import Row from "./Row";


export default interface IPortfolio extends
	Row
{
	id: number;
	user_id: number;
	name: string;
	create: number;
};
