import axios from "axios";

import config from "../../config";
import { sanitizeQuery } from "../../util/sanitizer";


const { uRL, key, } = config.api.coingecko;


class ExternalRequestException extends Error
{}


export default
{
	queryForCryptocurrency: async (query: string): Promise<CoingeckoCoin[]> =>
	{
		let response;

		try
		{
			const cleanedQuery: string = sanitizeQuery(query);

			response = await axios.request({
				method: "GET",
				url: `${uRL}/api/v3/search?query=${cleanedQuery}`,
				headers: {
					accept: "application/json",
					"x-cg-demo-api-key": key,
				},
			});
		}
		catch (error)
		{
			throw new ExternalRequestException("Error fetching external API: " + error);
		}

		return response.data.coins;
	},

	getCryptocurrencyProfileById: async (id: string): Promise<ICryptocurrency> =>
	{
		let response;

		try
		{
			const cleanedQuery: string = sanitizeQuery(id);

			response = await axios.request({
				method: "GET",
				url: `${uRL}api/v3/coins/${cleanedQuery}`,
				headers: {
					accept: "application/json",
					"x-cg-demo-api-key": key,
				},
			});

		}
		catch (error)
		{
			throw new ExternalRequestException("Error fetching external API: " + error);
		}

		if (!response.data.id)
		{
			throw new ExternalRequestException("Response did not provide \"response.data.id\"");
		}

		if (!response.data.symbol)
		{
			throw new ExternalRequestException("Response did not provide \"response.data.symbol\"");
		}

		if (!response.data.name)
		{
			throw new ExternalRequestException("Response did not provide \"response.data.name\"");
		}

		return {
			id: response.data.id,
			symbol: response.data.symbol,
			name: response.data.name,
		} as ICryptocurrency;
	},
};
