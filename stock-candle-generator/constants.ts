export type SupportedCandleInterval = 3 | 5 | 15 | 60 | 1440;

export const SUPPORTED_INTERVALS: SupportedCandleInterval[] = [
	3,
	5,
	15,
	60,
	1440,
];

export const SUPPORTED_CANDLE_INTERVAL_QUERIES: Record<SupportedCandleInterval, {
	candleSourceQuery: string,
	insertIntoQuery: string,
	deleteFromQuery: string,
}> = {
	3: {
		candleSourceQuery: `
			SELECT *
			FROM stock_candle_1m
			WHERE symbol = ?
			AND unix_ms_start >= ?
			AND unix_ms_end < ?
			ORDER BY unix_ms_start ASC;
		`,

		insertIntoQuery: `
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

		deleteFromQuery: `
			DELETE FROM
				stock_candle_3m
			WHERE
				symbol = ?
			AND id NOT IN (
				SELECT id FROM (
					SELECT id FROM stock_candle_3m WHERE symbol = ? ORDER BY unix_ms_start DESC LIMIT ?
				) AS recent
			);
		`
	},
	5: {
		candleSourceQuery: `
			SELECT *
			FROM stock_candle_1m
			WHERE symbol = ?
			AND unix_ms_start >= ?
			AND unix_ms_end < ?
			ORDER BY unix_ms_start ASC;
		`,

		insertIntoQuery: `
			INSERT INTO stock_candle_5m (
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

		deleteFromQuery: `
			DELETE FROM
				stock_candle_5m
			WHERE
				symbol = ?
			AND id NOT IN (
				SELECT id FROM (
					SELECT id FROM stock_candle_5m WHERE symbol = ? ORDER BY unix_ms_start DESC LIMIT ?
				) AS recent
			);
		`,
	},
	15: {
		candleSourceQuery: `
			SELECT *
			FROM stock_candle_5m
			WHERE symbol = ?
			AND unix_ms_start >= ?
			AND unix_ms_end < ?
			ORDER BY unix_ms_start ASC;
		`,

		insertIntoQuery: `
			INSERT INTO stock_candle_15m (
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

		deleteFromQuery: `
			DELETE FROM
				stock_candle_15m
			WHERE
				symbol = ?
			AND id NOT IN (
				SELECT id FROM (
					SELECT id FROM stock_candle_15m WHERE symbol = ? ORDER BY unix_ms_start DESC LIMIT ?
				) AS recent
			);
		`,

	},
	60: {
		candleSourceQuery: `
			SELECT *
			FROM stock_candle_15m
			WHERE symbol = ?
			AND unix_ms_start >= ?
			AND unix_ms_end < ?
			ORDER BY unix_ms_start ASC;
		`,

		insertIntoQuery: `
			INSERT INTO stock_candle_60m (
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

		deleteFromQuery: `
			DELETE FROM
				stock_candle_60m
			WHERE
				symbol = ?
			AND id NOT IN (
				SELECT id FROM (
					SELECT id FROM stock_candle_60m WHERE symbol = ? ORDER BY unix_ms_start DESC LIMIT ?
				) AS recent
			);
		`,
	},
	1440: {
		candleSourceQuery: `
			SELECT *
			FROM stock_candle_60m
			WHERE symbol = ?
			AND unix_ms_start >= ?
			AND unix_ms_end < ?
			ORDER BY unix_ms_start ASC;
		`,

		insertIntoQuery: `
			INSERT INTO stock_candle_1440m (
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

		deleteFromQuery: `
			DELETE FROM
				stock_candle_1440m
			WHERE
				symbol = ?
			AND id NOT IN (
				SELECT id FROM (
					SELECT id FROM stock_candle_1440m WHERE symbol = ? ORDER BY unix_ms_start DESC LIMIT ?
				) AS recent
			);
		`,
	}
};
