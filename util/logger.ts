export type LogLevel = "debug" | "info" | "warn" | "error";

require("dotenv").config();


const LOG_LEVEL_WEIGHTS: Record<LogLevel, number> = {
	error: 0,
	warn: 1,
	info: 2,
	debug: 3,
};


function isValidLevel(v: any): v is LogLevel
{
	return v === "debug" || v === "error" || v === "info" || v === "warn";
}

function shouldLog(_level: LogLevel): boolean
{
	return LOG_LEVEL_WEIGHTS[logLevel] >= LOG_LEVEL_WEIGHTS[_level];
}


let logLevel: LogLevel = isValidLevel(process.env.LOG_LEVEL) ? process.env.LOG_LEVEL : "info";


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

		console.debug(`🔧 [DEBUG]`, ...args);
	},

	error: function (...args: any[])
	{
		if (!shouldLog("error"))
		{
			return;
		}

		console.error(`❌ [ERROR]`, ...args);
	},

	info: function (...args: any[])
	{
		if (!shouldLog("info"))
		{
			return;
		}

		console.info(`🔵 [INFO]`, ...args);
	},

	warn: function (...args: any[])
	{
		if (!shouldLog("warn"))
		{
			return;
		}

		console.warn(`⚠️ [WARN]`, ...args);
	},
};
