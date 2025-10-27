require("dotenv").config();

import mysql from "mysql2";
import fetch from "node-fetch";

import config from "../config";


class ExternalRequestError extends Error {}


const FMP_API_KEY = config.api.financialModelingPrep.key;


async function insertEarningsRow(mySQLPool: mysql.Pool, row: any)
{
	const [stock]: any[] = await mySQLPool.promise().query(
		"SELECT cik FROM stock WHERE symbol = ? LIMIT 1",
		[row.symbol]
	);

	if (!stock.length)
	{
		console.warn(`⚠️ Skipping: No stock found for symbol ${row.symbol}`);
		return;
	}

	const cik = stock[0].cik;

	await mySQLPool.promise().query(
		`
			INSERT INTO stock_earnings
				(cik, report_date, eps_estimated, eps_actual, revenue_estimated, revenue_actual)
			VALUES (?, ?, ?, ?, ?, ?)
			ON DUPLICATE KEY UPDATE
				eps_estimated = VALUES(eps_estimated),
				eps_actual = VALUES(eps_actual),
				revenue_estimated = VALUES(revenue_estimated),
				revenue_actual = VALUES(revenue_actual);
		`,
		[
			cik,
			row.date,
			row.epsEstimated,
			row.epsActual,
			row.revenueEstimated,
			row.revenueActual,
		]
	);
}


async function collectEarningsReports(mySQLPool: mysql.Pool)
{
	async function fetchEarnings(): Promise<any[]>
	{
		/**
		* @notice Example response format:
			[
				{
					symbol: 'NVDA',
					date: '2025-05-28',
					epsActual: 0.81,
					epsEstimated: 0.737,
					revenueActual: 44062000000,
					revenueEstimated: 43334160366,
					lastUpdated: '2025-08-22'
				}
			]
		*/

		const res = await fetch(`https://financialmodelingprep.com/stable/earnings-calendar?apikey=${FMP_API_KEY}`);

		if (!res.ok)
		{
			throw new ExternalRequestError(`FMP API error: ${res.statusText}`);
		}

		return res.json();
	}

	try
	{
		const data: any[] = await fetchEarnings();

		if (!Array.isArray(data))
		{
			console.error("Unexpected earnings API response:", data);

			return;
		}

		for (const row of data)
		{
			try
			{
				await insertEarningsRow(mySQLPool, row);
			}
			catch (err)
			{
				console.error(`❌ Error inserting earnings for ${row.symbol}:`, err);
			}
		}

		console.log(`✅ Processed ${data.length} earnings records`);
	}
	catch (err)
	{
		console.error("Error collecting earnings reports:", err);
	}
}


export default async (mySQLPool: mysql.Pool) =>
{
	if (process.env.ENABLE_STOCK_EARNINGS_RECORDER !== "true")
	{
		console.log("🔴 [stock-earnings-recorder] Disabled via configuration");
		return;
	}

	const intervalMinutes = process.env.STOCK_EARNINGS_RECORDER_INTERVAL ? Number(
		process.env.STOCK_EARNINGS_RECORDER_INTERVAL
	) : 360

	const intervalMs = intervalMinutes * 60 * 1000;

	setTimeout(
		async () =>
		{
			await collectEarningsReports(mySQLPool);

			setInterval(
				async () =>
				{
					return await collectEarningsReports(mySQLPool);
				},
				intervalMs
			);

		},
		intervalMs
	);

	console.log(`🔵 [stock-earnings-recorder] Starting stock earnings recorder: first run in ${intervalMinutes} minutes, then every ${intervalMinutes} minutes..`);
};
