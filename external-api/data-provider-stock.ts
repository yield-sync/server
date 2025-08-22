import axios from "axios";

import config from "../config";


const { uRL: fURL, key: fKey, } = config.api.financialModelingPrep;


// Classes
class ExternalRequestError extends
	Error
{}


const getStockProfileByCik = async (cik: string): Promise<IStock | null> =>
{
	try
	{
		const symbol = await getStockTickerFromCik(cik);

		if (!symbol) throw new Error("Invalid CIK passed");

		return await getStockProfileBySymbol(symbol);
	}
	catch (error)
	{
		throw new ExternalRequestError("[getStockProfileByCik] Error fetching from external API: " + error);
	}
};

// TODO possibly replace with polygon.io API
const getStockProfileBySymbol = async (symbol: string): Promise<IStock | null> =>
{
	try
	{
		const response = await axios.get(
			`${fURL}/stable/profile?symbol=${symbol}&apikey=${fKey}`
		);

		if (response.data.length == 0)
		{
			return null;
		}

		return {
			cik: response.data[0].cik,
			symbol: response.data[0].symbol,
			exchange: response.data[0].exchange.toLowerCase(),
			industry: response.data[0].industry,
			name: response.data[0].companyName,
			sector: response.data[0].sector,
			address: response.data[0].address,
			ceo: response.data[0].ceo,
			city: response.data[0].city,
			country: response.data[0].country,
			description: response.data[0].description,
			fullTimeEmployees: response.data[0].fullTimeEmployees,
			ipoDate: response.data[0].ipoDate,
			isEtf: response.data[0].isEtf,
			phone: response.data[0].phone,
			price_on_refresh: response.data[0].price,
			state: response.data[0].state,
			website: response.data[0].website,
			zip: response.data[0].zip,
		} as IStock;
	}
	catch (error)
	{
		throw new ExternalRequestError("[getStockProfileBySymbol] Error fetching from external API: " + error);
	}
};

const getStockTickerFromCik = async (cik: string): Promise<string|null> =>
{
	const { uRL: purl, key: pkey, } = config.api.polygonio;

	// First get the symbol by the cik
	const res = await axios.get(
		`${purl}/v3/reference/tickers?market=stocks&active=true&order=asc&limit=1&cik=${cik}&sort=ticker&apiKey=${pkey}`
	);

	if (res.data.status !== "OK" || !res.data.results || res.data.results.length === 0)
	{
		return null;
	}

	if (res?.data[0]?.warning)
	{
		return null;
	}

	if (!("ticker" in res.data.results[0]))
	{
		return null;
	}

	return res.data.results[0].ticker;
};

// TODO possibly replace with polygon.io API
const queryForStockBySymbol = async (symbol: string): Promise<any[]> =>
{
	try
	{
		const response = await axios.get(
			`${fURL}/stable/search-symbol?query=${symbol}&apikey=${fKey}`
		);

		let stocks: any[] = [
		];

		for (let i = 0; i < response.data.length; i++)
		{
			stocks.push(
				{
					name: response.data[i].name,
					symbol: response.data[i].symbol,
					exchange: response.data[i].exchange,
				} as any
			);
		}

		return stocks;
	}
	catch (error)
	{
		throw new ExternalRequestError("[queryForStockBySymbol] Error fetching from external API: " + error);
	}
};


export default {
	getStockProfileByCik,
	getStockProfileBySymbol,
	queryForStockBySymbol,
};
