

type StockCreate = Load & {
	exchange: string;
	cik: string;
	name?: string;
	symbol?: string;
};

type StockSearchQuery = {
	refreshed: boolean,
	stock: IStock,
	dBStockWithExSymbolFound: boolean,
}

type ResponseStockCandle1m = {

}

type StockDelete = Load & {
	stock_cik: string,
}
