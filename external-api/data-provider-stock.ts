import axios from "axios";

import config from "../config";


const { uRL: fURL, key: fKey, } = config.api.financialModelingPrep;
const { uRL: purl, key: pkey, } = config.api.polygonio;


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
		const fMPResponse = await axios.get(`${fURL}/stable/profile?symbol=${symbol}&apikey=${fKey}`);

		if (fMPResponse.data.length == 0)
		{
			return null;
		}

		const polygonioResponse = await axios.get(`${purl}/v3/reference/tickers/${symbol.toUpperCase()}?apiKey=${pkey}`);

		if (polygonioResponse.data.status !== "OK" || !polygonioResponse.data.results)
		{
			return null;
		}

		const FMP_STOCK_PROFILE = fMPResponse.data[0];
		const PIO_STOCK_PROFILE = polygonioResponse.data.results;

		return {
			cik: FMP_STOCK_PROFILE.cik,
			symbol: FMP_STOCK_PROFILE.symbol,
			exchange: FMP_STOCK_PROFILE.exchange.toLowerCase(),
			industry: FMP_STOCK_PROFILE.industry,
			name: FMP_STOCK_PROFILE.companyName,
			sector: FMP_STOCK_PROFILE.sector,
			address: FMP_STOCK_PROFILE.address,
			ceo: FMP_STOCK_PROFILE.ceo,
			city: FMP_STOCK_PROFILE.city,
			country: FMP_STOCK_PROFILE.country,
			description: FMP_STOCK_PROFILE.description,
			fullTimeEmployees: FMP_STOCK_PROFILE.fullTimeEmployees,
			ipoDate: FMP_STOCK_PROFILE.ipoDate,
			isEtf: FMP_STOCK_PROFILE.isEtf,
			phone: FMP_STOCK_PROFILE.phone,
			price_on_refresh: FMP_STOCK_PROFILE.price,
			state: FMP_STOCK_PROFILE.state,
			website: FMP_STOCK_PROFILE.website,
			zip: FMP_STOCK_PROFILE.zip,
			share_class_shares_outstanding: PIO_STOCK_PROFILE.share_class_shares_outstanding,
			weighted_shares_outstanding: PIO_STOCK_PROFILE.weighted_shares_outstanding,
			refreshed_on: (new Date()).toISOString(),
		} as IStock;
	}
	catch (error)
	{
		throw new ExternalRequestError("[getStockProfileBySymbol] Error fetching from external API: " + error);
	}
};

const getStockTickerFromCik = async (cik: string): Promise<string|null> =>
{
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
