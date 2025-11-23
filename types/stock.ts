

type StockCreate = Load & {
	exchange: string;
	cik: string;
	name?: string;
	symbol?: string;
};

type ResponseStockCandle1m = {

}

type StockDelete = Load & {
	stock_cik: string,
}
