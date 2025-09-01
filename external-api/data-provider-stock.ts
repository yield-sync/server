type GetStockProfileParameters = {
	cik?: string | null;
	symbol?: string | null
};


import axios from "axios";

import config from "../config";


const { uRL: fURL, key: fKey, } = config.api.financialModelingPrep;
const { uRL: purl, key: pkey, } = config.api.polygonio;


// Classes
class ExternalRequestException extends
	Error
{}

class InvalidParametersException extends
	Error
{}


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

	return polygonioTickerResults.data.results[0].ticker;
}


export default
{
	getStockProfile: async ({ cik = null, symbol = null }: GetStockProfileParameters): Promise<IStock> =>
	{
		if (!cik && !symbol)
		{
			throw new InvalidParametersException("Must provide either a CIK or a symbol");
		}

		let _cik = cik;
		let _symbol = symbol;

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

			const fMPStockProfile = await axios.get(`${fURL}/stable/profile-cik?cik=${_cik}&apikey=${fKey}`);

			if (fMPStockProfile.data.length == 0)
			{
				throw new Error("FMP Could not fetch stock profile for CIK: " + _cik);
			}

			const polygonioStockProfile = await axios.get(
				`${purl}/v3/reference/tickers/${_symbol.toUpperCase()}?apiKey=${pkey}`
			);

			if (polygonioStockProfile.data.status !== "OK" || !polygonioStockProfile.data.results)
			{
				throw new Error("Polygon.io Could not fetch stock profile for symbol: " + _symbol.toUpperCase());
			}

			const FMP_STOCK_PROFILE = fMPStockProfile.data[0];
			const PIO_STOCK_PROFILE = polygonioStockProfile.data.results;

			// Merge the two profiles, giving precedence to FMP data where available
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
				description: `polygon.io Description: ${PIO_STOCK_PROFILE.description}\n\nFMP Description: ${FMP_STOCK_PROFILE.description}`,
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
			throw new ExternalRequestException("[getStockProfile] Error fetching from external API: " + error);
		}
	},

	getStockFinancialsByCik: async (cik: string): Promise<any[]> =>
	{
		try
		{
			const polygonioStockFinancials = await axios.get(
				`${purl}/vX/reference/financials?cik=${cik}&apiKey=${pkey}`
			);

			if (polygonioStockFinancials.data.status !== "OK" || polygonioStockFinancials.data.results.length == 0)
			{
				throw new ExternalRequestException(
					"[getStockFinancialsByCik] Bad Response:" + polygonioStockFinancials.data
				);
			}

			return polygonioStockFinancials.data.results;
		}
		catch (error)
		{
			throw new ExternalRequestException("[getStockFinancialsByCik] Error fetching from external API: " + error);
		}
	}
};
