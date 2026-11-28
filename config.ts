require("dotenv").config();


export default
{
	// [heroku]
	nodeENV: process.env.NODE_ENV || "development",
	port: process.env.PORT || 5000,

	api: {
		brevo: {
			key: process.env.API__BREVO__KEY,
		},
		coingecko: {
			uRL: "https://api.coingecko.com/",
			key: process.env.API__COINGECKO__KEY,

		},
		financialModelingPrep: {
			uRL: "https://financialmodelingprep.com",
			key: process.env.API__FINANCIAL_MODELING_PREP__KEY,
		},
		massive: {
			uRL: "https://api.massive.com",
			key: process.env.API__MASSIVE__KEY,
		},
	},

	app: {
		domain: "yieldsync.xyz",

		baseURL: {
			client: process.env.APP__BASE_URL || "http://localhost:8080",
			server: process.env.APP__BASE_URL || "http://localhost:5000",
		},

		database: {
			url: process.env.APP__DATABASE__URL || null,
			host: process.env.APP__DATABASE__HOST,
			user: process.env.APP__DATABASE__USER,
			password: process.env.APP__DATABASE__PASSWORD,
			port: process.env.APP__DATABASE__PORT,
			// Schema is owned by the database-initializer repo (yield_sync_v1)
			name: process.env.APP__DATABASE__NAME || "yield_sync_v1",
		},

		candlesticks: {
			// Maximum number of candles per interval
			maximumCandlesPerInterval: process.env.APP__CANDLESTICKS__MAXIMUM_CANDLES_PER_INTERVAL || 600,
		},

		secretKey: process.env.APP__SECRET_KEY,
	},
};
