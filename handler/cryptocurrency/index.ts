import mysql from "mysql2";

import Handler from "../Handler";
import extAPIDataProviderCryptocurrency from "../../external-interfacer/data-provision/data-provider-cryptocurrency";
import DatabaseCryptocurrency from "../../database/DatabaseCryptocurrency";
import DatabaseQueryCryptocurrency from "../../database/DatabaseQueryCryptocurrency";


const ONE_WEEK_IN_MINUTES: number = 10080;
const ONE_WEEK_IN_MS: number = ONE_WEEK_IN_MINUTES * 60 * 100;


export default class Cryptocurrency extends
    Handler
{
    private _databaseCryptocurrency: DatabaseCryptocurrency;

    private _databaseQueryCryptocurrency: DatabaseQueryCryptocurrency;

    public ERROR_STOCK_PROFILE_EXTERNALLY_NOT_FOUND: string = "⚠️ Nothing returned from external source for symbol";


    constructor(mySQLPool: mysql.Pool)
    {
        super();

        this._databaseCryptocurrency = new DatabaseCryptocurrency(mySQLPool);
        this._databaseQueryCryptocurrency = new DatabaseQueryCryptocurrency(mySQLPool);
    }


    private async _getCryptocurrencyLikeQuery(query: string)
    {
        // Get from external source the crypto that fit the query
        const cryptoResults: CoingeckoCoin[] = await extAPIDataProviderCryptocurrency.queryForCryptocurrency(query);

        // Add it to the database if it doesnt exist already
        for (let i: number = 0; i < cryptoResults.length; i++)
        {
            let cryptocurrencyWithId = await this._databaseCryptocurrency.getCryptocurrencyById(cryptoResults[i].id);

            if (cryptocurrencyWithId.length == 0)
            {
                await this._databaseCryptocurrency.createCryptocurrency(
                    {
                        id: cryptoResults[i].id,
                        name: cryptoResults[i].name,
                        symbol: cryptoResults[i].symbol,
                        sector: "Decentralized Protocol",
                        industry: "Decentralized Protocol",
                    } as ICryptocurrency
                );
            }
        }
    }


    public createNewAssetById = async (id: string): Promise<ICryptocurrency> =>
    {
        const dBAsset: ICryptocurrency[] = await this._databaseCryptocurrency.getCryptocurrencyById(id);

        if (dBAsset.length > 0)
        {
            throw new Error("Cryptocurrency already exists");
        }

        const externalCryptocurrency: ICryptocurrency = await extAPIDataProviderCryptocurrency.getCryptocurrencyProfileById(id);

        if (!externalCryptocurrency)
        {
            throw new Error(this.ERROR_STOCK_PROFILE_EXTERNALLY_NOT_FOUND);
        }

        await this._databaseCryptocurrency.createCryptocurrency(externalCryptocurrency);

        return externalCryptocurrency;
    };

    public readCryptocurrencyById = async (id: string): Promise<ICryptocurrency> =>
    {
        const dBAsset: ICryptocurrency[] = await this._databaseCryptocurrency.getCryptocurrencyById(id);

        if (dBAsset.length == 0)
        {
            throw new Error("Cryptocurrency not found");
        }

        return dBAsset[0];
    };

    public searchCryptocurrencyByLikeSymbol = async (query: string, utilizeExternalSource: boolean = false): Promise<{
        updatedDB: boolean,
        results: ICryptocurrency[]
    }> =>
    {
        let updateDBRequired: boolean = false;

        if (utilizeExternalSource)
        {
            const now: number = (new Date()).getTime();

            const queryCrypto: IQueryCryptocurrency[] = await this._databaseQueryCryptocurrency.getByQuery(query);

            if (queryCrypto.length > 0)
            {
                const lastRefresh: number = (new Date(queryCrypto[0].last_updated)).getTime();

                const updatedOverAWeekAgo: boolean = now - lastRefresh >= ONE_WEEK_IN_MS;

                if (updatedOverAWeekAgo)
                {
                    updateDBRequired = true;
                }
            }
            else
            {
                await this._databaseQueryCryptocurrency.create(query);

                updateDBRequired = true;
            }

            if (updateDBRequired)
            {
                await this._getCryptocurrencyLikeQuery(query);

                await this._databaseQueryCryptocurrency.updatedNow(query);
            }
        }

        return {
            updatedDB: updateDBRequired,
            results: await this._databaseCryptocurrency.getCryptocurrencyByLikeSymbol(query),
        };
    };
}

