import Row from "./Row";


export default interface IUser extends
	Row
{
	id: number;
	email: string;
	password: string;
	admin: number;
	verified: number;
	created: Date;
};
