export type LogLevel = "debug" | "info" | "warn" | "error";

require("dotenv").config();


const LOG_LEVEL_WEIGHTS: Record<LogLevel, number> = {
	error: 0,
	warn: 1,
	info: 2,
	debug: 3,
};

let logLevel: LogLevel = process.env.LOG_LEVEL as LogLevel || "info";


function shouldLog(_level: LogLevel): boolean
{
	return LOG_LEVEL_WEIGHTS[logLevel] >= LOG_LEVEL_WEIGHTS[_level];
}


export default {
	setLevel: function (newLogLevel: LogLevel)
	{
		if (!(newLogLevel in LOG_LEVEL_WEIGHTS))
		{
			throw new Error(`Unknown log level: ${newLogLevel}`);
		}

		logLevel = newLogLevel;
	},

	debug: function (...args: any[])
	{
		if (!shouldLog("debug"))
		{
			return;
		}

		console.debug(`🔧 [DEBUG][${new Date().toISOString()}]`, ...args);
	},

	info: function (...args: any[])
	{
		if (!shouldLog("info"))
		{
			return;
		}

		console.info(`📢 [INFO][${new Date().toISOString()}]`, ...args);
	},

	warn: function (...args: any[])
	{
		if (!shouldLog("warn"))
		{
			return;
		}

		console.warn(`⚠️ [WARN][${new Date().toISOString()}]`, ...args);
	},

	error: function (...args: any[])
	{
		if (!shouldLog("error"))
		{
			return;
		}

		console.error(`❌ [ERROR][${new Date().toISOString()}]`, ...args);
	},
};
