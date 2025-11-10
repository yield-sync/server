import config from "../config";
import { dBBuilderProduction } from "./db-builder";
import logger from "../util/logger";


require("dotenv").config();


class InitializerError extends
	Error
{}


async function main()
{
	if (!process.env.NO_CACHE || process.env.NO_CACHE != "1")
	{
		logger.warn("ENV NO_CACHE not set to 1");
	}

	if (!config.app.secretKey)
	{
		throw new InitializerError("Missing secret values");
	}

	if (!config.api.coingecko.key || !config.api.coingecko.uRL)
	{
		throw new InitializerError("Missing api.coingecko values");
	}

	if (!config.api.financialModelingPrep.uRL || !config.api.financialModelingPrep.key)
	{
		throw new InitializerError("Missing api.financialModelingPrep values");
	}

	if (
		!config.app.database.url && (
			!config.app.database.host ||
			!config.app.database.name ||
			!config.app.database.password ||
			!config.app.database.user
		)
	)
	{
		throw new InitializerError("Missing SQL database connection values");
	}

	if (process.env.SKIP_DB_BUILDER === "1")
	{
		logger.warn("Skipping DB Builder");
		return;
	}

	if (process.env.ENABLE_DB_BUILDER == "true")
	{
		await dBBuilderProduction();
	}
	else
	{
		logger.warn("[initializer] DB Builder not running in initializer");
	}
}

if (require.main === module)
{
	try
	{
		main();
	}
	catch (e)
	{
		throw new InitializerError(e);
	}
}
