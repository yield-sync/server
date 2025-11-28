import Row from "./Row";


export default interface IStock extends
	Row
{
	cik: string;
	symbol: string;

	exchange: string;

	industry: string;
	name: string;
	sector: string;

	address: string;
	ceo: string;
	city: string;
	country: string;
	fullTimeEmployees: string;
	ipoDate: string;
	isEtf: string;
	phone: string;
	price_on_refresh: number;
	state: string;
	website: string;
	zip: string;

	description: string;

	refreshed_on: string;

	share_class_shares_outstanding?: string;
	weighted_shares_outstanding?: string;
};
