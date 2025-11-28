require("dotenv").config();

import mysql from "mysql2";
import WebSocket from "ws";

import DatabaseStockCandle1m from "../../database/DatabaseStockCandle1m";
import logger from "../../util/logger";


export default class StockCandleGeneratorMinute
{
	readonly MS_BASE_DELAY: number = 2000;
	readonly MS_MAX_DELAY: number = 60000 * 5;
	readonly LABEL: string = "[StockCandleGeneratorMinute]";


	private subscribed: boolean = false;

	private reconnectAttempts: number = 0;

	private socketUrl: string = "wss://delayed.massive.com";

	private databaseStockCandle1m: DatabaseStockCandle1m;

	private mySQLPool: mysql.Pool;

	private ws: WebSocket | null = null;


	constructor(mySQLPool: mysql.Pool, delayedCandles: boolean)
	{
		this.mySQLPool = mySQLPool;

		this.databaseStockCandle1m = new DatabaseStockCandle1m(this.mySQLPool);

		if (!delayedCandles)
		{
			this.socketUrl = "wss://socket.massive.com";
		}
	}


	private decodeReason = (reason: Buffer): string =>
	{
		return reason instanceof Buffer && reason.length > 0 ? reason.toString("utf8") : "(no reason provided)";
	};


	private connectWebSocket = () =>
	{
		logger.info(`⏳ ${this.LABEL} Connecting to Massive Inc websocket..`);

		this.ws = new WebSocket(`${this.socketUrl}/stocks`);

		this.ws.on(
			"open",
			() =>
			{
				logger.info(`✅ ${this.LABEL} Connected to Massive Inc. websocket`);

				// Authenticate
				this.ws!.send(
					JSON.stringify({
						action: "auth",
						params: process.env.API__MASSIVE__KEY,
					})
				);

				logger.info(`⏳ ${this.LABEL} Authenticating..`);
			}
		).on(
			"message",
			async (raw) =>
			{
				let messages;

				const blacklist: string[] = process.env.BLACK_LISTED_SYMBOLS?.split(',') ?? [];

				try
				{
					messages = JSON.parse(raw.toString());
				}
				catch (err)
				{
					logger.error(`${this.LABEL} Failed to parse message`, err);
					return;
				}

				for (const msg of messages)
				{
					// Auth success → subscribe
					if (msg.ev === "status" && msg.status === "auth_success")
					{
						logger.info(`✅ ${this.LABEL} Authentication successful`);

						logger.info(`⏳ ${this.LABEL} Subscribing to "AM.*"..`);

						this.ws!.send(
							JSON.stringify({
								action: "subscribe",
								params: "AM.*",
							})
						);

						this.reconnectAttempts = 0;

						continue;
					}

					// Candlestick minute data
					if (msg.ev === "AM")
					{
						if (this.subscribed == false)
						{
							this.subscribed = true;

							logger.info(`✅ ${this.LABEL} Subscribed to "AM.*"!`);
						}

						if (blacklist.includes(msg.sym.toUpperCase()))
						{
							logger.debug("Skipping symbol", msg.sym);

							continue;
						}

						try
						{
							await this.databaseStockCandle1m.create({
								symbol: msg.sym,
								open: msg.o,
								close: msg.c,
								high: msg.h,
								low: msg.l,
								volume: msg.v,
								unix_ms_start: msg.s,
								unix_ms_end: msg.e,
							});

							await this.databaseStockCandle1m.deleteOldCandlesBySymbol(msg.sym);
						}
						catch (err)
						{
							logger.info(
								`${this.LABEL} Error occured for symbol ${msg.sym} to see error enable debug logging`
							);

							logger.debug(`${this.LABEL} DB insert error:`, err);
						}
					}
				}
			}
		).on(
			"error",
			(err) =>
			{
				logger.error(`❌ ${this.LABEL} Failed to connect`, err);

				return;
			}
		).on(
			"close",
			(code: number, reason: Buffer) =>
			{
				const reasonText = this.decodeReason(reason);

				logger.error(`🔴 ${this.LABEL} WebSocket closed. Code=${code} Reason=${reasonText}`);

				// Prevent old socket from being used
				this.ws = null;
				this.subscribed = false;

				this.reconnectAttempts++;

				const delay = Math.min(this.MS_BASE_DELAY * 2 ** this.reconnectAttempts, this.MS_MAX_DELAY);

				logger.info(
					`⏳ ${this.LABEL} Reconnecting in ${(delay / 1000).toFixed(1)} seconds (attempt ${this.reconnectAttempts})..`
				);

				setTimeout(this.connectWebSocket, delay);
			}
		);
	}


	public async run(): Promise<void>
	{
		logger.info(`🟢 ${this.LABEL} Running`);

		this.connectWebSocket();
	}
}

