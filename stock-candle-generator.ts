import mysql from "mysql2";


async function aggregateCandles(mySQLPool: mysql.Pool, candleInterval: number)
{
	// Get the current time and round down to the nearest minute (00 seconds)
	const now = new Date();
	now.setSeconds(0, 0);

	// End = current rounded minute in ms
	const end = now.getTime();

	// Start = (candleInterval) minutes before, in ms
	const start = end - candleInterval * 60 * 1000;

	console.log("Running candle generation for:", candleInterval);
	console.log("Start (ms):", start);
	console.log("End (ms):", end);

	// Aggregate Xm candles into Xm candles for each symbol
	const [symbols]: any[] = await mySQLPool.promise().query("SELECT DISTINCT symbol FROM stock_candle_1m");

	for (const row of symbols)
	{
		const symbol = row.symbol;

		const [candles]: any[] = await mySQLPool.promise().query(
		`
			SELECT *
			FROM stock_candle_1m
			WHERE symbol = ?
			AND unix_ms_start >= ?
			AND unix_ms_end < ?
			ORDER BY unix_ms_start ASC
		`,
			[symbol, start, end]
		);

		if (candles.length === 0) continue;

		const open = candles[0].open;

		const close = candles[candles.length - 1].close;

		const high = Math.max(...candles.map(c => c.high));

		const low = Math.min(...candles.map(c => c.low));

		const volume = candles.reduce((sum, c) => sum + c.volume, 0);

		if (symbol == 'FAKE')
		{
			console.log('FAKE', candles);
			console.log(symbol, open, close, high, low, volume);
		}

		switch (candleInterval)
		{
			case 3:
				await mySQLPool.promise().query(
					`
						INSERT INTO stock_candle_3m (
							symbol,
							open,
							close,
							high,
							low,
							volume,
							unix_ms_start,
							unix_ms_end,
							start,
							end
						)
						VALUES
							(?, ?, ?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?), FROM_UNIXTIME(?))
						;
					`,
					[symbol, open, close, high, low, volume, start, end, Math.floor(start / 1000), Math.floor(end / 1000)]
				);

				await mySQLPool.promise().query(
					`
						DELETE FROM
							stock_candle_3m
						WHERE
							symbol = ?
						AND id NOT IN (
							SELECT id FROM (
								SELECT
									id
								FROM
									stock_candle_3m
								WHERE
									symbol = ?
								ORDER BY
									unix_ms_start
								DESC
								LIMIT ?
							) AS recent
						);
					`,
					[symbol, symbol, 30]
				);
				break;

			default:
				throw Error("Unsopported candleInterval")
		}
	}
}


export default async (mySQLPool: mysql.Pool, candleInterval) =>
{
	// Calculate ms until next x-minute mark
	const now = new Date();

	const delay = (candleInterval - (now.getMinutes() % candleInterval)) * 60 * 1000 - now.getSeconds() * 1000 - now.getMilliseconds()


	console.log(
		`Waiting ${delay / 1000} seconds before running ${candleInterval} min trade candle generator..`
	)

	setTimeout(
		() => {
			aggregateCandles(mySQLPool, candleInterval);

			// Run every x minutes after that
			setInterval(() => aggregateCandles(mySQLPool, candleInterval), candleInterval * 60 * 1000);
		},
		delay
	);
}

