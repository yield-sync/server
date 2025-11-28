
import Row from "./Row";


export default interface IVerification extends
	Row
{
	id: number;
	user_id: number;
	attempts: number;
	name: string;
	pin: string;
	created: Date;
};
