type GetStockProfileParameters = {
	cik?: string | null;
	symbol?: string | null
};


import axios from "axios";
import { IStockFinancialResults, referenceClient } from "@polygon.io/client-js";

import config from "../config";


const { uRL: fURL, key: fKey, } = config.api.financialModelingPrep;
const { uRL: purl, key: pkey, } = config.api.polygonio;


const getCikFromSymbol = async (symbol: string): Promise<string> =>
{
	symbol = symbol.trim().toUpperCase();

	// Get the CIK from polygon.io by symbol
	const polygonioTickerResults = await axios.get(`${purl}/v3/reference/tickers/${symbol}?apiKey=${pkey}`);

	if (
		polygonioTickerResults.data.status !== "OK" ||
		!polygonioTickerResults.data.results ||
		polygonioTickerResults.data.results.length === 0 ||
		!("cik" in polygonioTickerResults.data.results)
	)
	{
		throw new ExternalRequestException("Could not find CIK for symbol from polygon.io: " + symbol);
	}

	return polygonioTickerResults.data.results.cik;
}

const getSymbolFromCik = async (cik: string): Promise<string> =>
{
	cik = cik.trim();

	// Get the symbol from polygon.io by CIK
	const polygonioTickerResults = await axios.get(
		`${purl}/v3/reference/tickers?market=stocks&active=true&limit=1&cik=${cik}&apiKey=${pkey}`
	);

	if (
		polygonioTickerResults.data.status !== "OK" ||
		!polygonioTickerResults.data.results ||
		polygonioTickerResults.data.results.length === 0 ||
		!("ticker" in polygonioTickerResults.data.results[0])
	)
	{
		throw new ExternalRequestException("Could not find symbol for CIK from polygon.io: " + cik);
	}

	return polygonioTickerResults.data.results[0].ticker.toUpperCase();
}


export default
{
	getStockProfile: async ({ cik = null, symbol = null }: GetStockProfileParameters): Promise<IStock> =>
	{
		if (!cik && !symbol)
		{
			throw new InvalidParametersException("Must provide either a CIK or a symbol");
		}

		let _cik: string | null = cik;
		let _symbol: string | null = symbol ? symbol.trim().toUpperCase() : null;

		try
		{
			if (_cik && !_symbol)
			{
				_symbol = await getSymbolFromCik(_cik);
			}

			if (!_cik && _symbol)
			{
				_cik = await getCikFromSymbol(_symbol);
			}
		}
		catch (error)
		{
			throw new InvalidParametersException("[getStockProfile] Could not set CIK or symbol: " + error);
		}

		let fMPStockProfile;

		try
		{
			fMPStockProfile = await axios.get(`${fURL}/stable/profile-cik?cik=${_cik}&apikey=${fKey}`);
		}
		catch (error)
		{
			throw new ExternalRequestException(
				`[getStockProfile] FMP Could not fetch stock profile for CIK ${_cik}: ${String(error)}`
			);
		}

		if (fMPStockProfile.data.length == 0)
		{
			throw new ExternalRequestException("FMP Could not fetch stock profile for CIK: " + _cik);
		}

		let polygonioStockProfile;

		try
		{
			polygonioStockProfile = await axios.get(`${purl}/v3/reference/tickers/${_symbol}?apiKey=${pkey}`);
		}
		catch (error)
		{
			throw new ExternalRequestException("[getStockProfile] Error fetching from external API: " + error);
		}

		if (polygonioStockProfile.data.status !== "OK" || !polygonioStockProfile.data.results)
		{
			throw new ExternalRequestException("Polygon.io Could not fetch stock profile for symbol: " + _symbol);
		}

		const FMP_STOCK_PROFILE = fMPStockProfile.data[0];
		const PIO_STOCK_PROFILE = polygonioStockProfile.data.results;

		// Merge the two profiles, giving precedence to FMP data where available
		return {
			cik: _cik,
			symbol: _symbol,
			exchange: PIO_STOCK_PROFILE.primary_exchange.toLowerCase(),
			industry: FMP_STOCK_PROFILE.industry,
			name: PIO_STOCK_PROFILE.name,
			sector: FMP_STOCK_PROFILE.sector,
			address: FMP_STOCK_PROFILE.address,
			ceo: FMP_STOCK_PROFILE.ceo,
			city: FMP_STOCK_PROFILE.city,
			country: FMP_STOCK_PROFILE.country,
			description: `polygon.io: ${PIO_STOCK_PROFILE.description}\n\nFMP: ${FMP_STOCK_PROFILE.description}`,
			fullTimeEmployees: FMP_STOCK_PROFILE.fullTimeEmployees,
			ipoDate: PIO_STOCK_PROFILE.list_date,
			isEtf: FMP_STOCK_PROFILE.isEtf,
			phone: FMP_STOCK_PROFILE.phone,
			price_on_refresh: FMP_STOCK_PROFILE.price,
			state: FMP_STOCK_PROFILE.state,
			website: FMP_STOCK_PROFILE.website,
			zip: FMP_STOCK_PROFILE.zip,
			share_class_shares_outstanding: PIO_STOCK_PROFILE.share_class_shares_outstanding || 0,
			weighted_shares_outstanding: PIO_STOCK_PROFILE.weighted_shares_outstanding || 0,
			refreshed_on: (new Date()).toISOString(),
		} as IStock;
	},

	getStockFinancialsByCik: async (cik: string): Promise<any[]> =>
	{
		let polygonioStockFinancials: IStockFinancialResults;

		try
		{
			const pioRest = referenceClient(pkey, purl);

			// Fetch financials from polygon.io
			polygonioStockFinancials = await pioRest.stockFinancials({ cik });
		}
		catch (error)
		{
			throw new ExternalRequestException("[getStockFinancialsByCik] Error fetching from external API: " + error);
		}

		if (polygonioStockFinancials.status !== "OK" || polygonioStockFinancials.results.length == 0)
		{
			throw new ExternalRequestException(
				`[getStockFinancialsByCik] Bad Response: ${JSON.stringify(polygonioStockFinancials)}`
			);
		}

		return polygonioStockFinancials.results;
	}
};
