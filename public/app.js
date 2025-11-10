import { renderLogin } from './components/login.js';
import { renderHeader } from './components/header.js';
import { renderHome } from './components/home.js';
import { renderTransactions } from './components/transactions.js';
import { renderAnalysis } from './components/analysis.js';
import { getExchangeRatesAPI, saveData, calculatePositions, getQuoteAPI, convertToEUR, getHistoricalDataAPI } from './components/shared.js';

export const App = () => {
    const app = document.getElementById('app');
    const lockScreen = document.getElementById('lock-screen');
    const pageContent = document.getElementById('page-content');
    const navHome = document.getElementById('nav-home');
    const navTransactions = document.getElementById('nav-transactions');
    const navAnalysis = document.getElementById('nav-analysis');
    const navRefreshButton = document.getElementById('refresh-prices-button');
    const navLockButton = document.getElementById('lock-app-button');
    const pageTitle = document.getElementById('page-title');

    let encryptionKey;
    let transactions = [];
    let exchangeRates = { EUR: 1 };
    let header, home;
    let cache = {};
    let isRefreshing = false;

    let portfolioAssets = [];

    const onLogin = async (key, initialTransactions) => {
        encryptionKey = key;
        transactions = initialTransactions;
        lockScreen.classList.add('hidden');
        app.classList.remove('hidden');
        
        exchangeRates = await getExchangeRatesAPI();
        header = renderHeader(transactions, onLock, refreshData);

        await router();

        // Start auto-refresh
        setInterval(refreshData, 60000);

        navRefreshButton.addEventListener('click', refreshData);
        navLockButton.addEventListener('click', onLock);
    };

    const onLock = () => {
        encryptionKey = null;
        transactions = [];
        cache = {};
        portfolioAssets = [];
        app.classList.add('hidden');
        lockScreen.classList.remove('hidden');
    };

    const onTransactionAdded = (newTransaction) => {
        transactions.push(newTransaction);
        saveData(encryptionKey, transactions);
        cache = {}; // Clear cache
        portfolioAssets = [];
        router();
    };

    const getMsciData = async (startDate) => {
        const today = new Date();
        const msciRawData = await getHistoricalDataAPI('URTH', startDate, today.toISOString().split('T')[0]);

        if (!msciRawData || Object.keys(msciRawData).length === 0) {
            return null;
        }
        
        return msciRawData;
    };

    const rebuildPortfolioHistory = async (currentTransactions) => {
        console.log("Rebuilding portfolio history...")
        const assets = calculatePositions(currentTransactions, exchangeRates);
        if (assets.length === 0) {
            return { portfolioHistory: [], msciRawData: null };
        }

        const today = new Date().toISOString().split('T')[0];
        const earliestPurchaseDate = currentTransactions.reduce((earliest, t) => {
            return new Date(t.date) < new Date(earliest) ? t.date : earliest;
        }, today);

        const historyPromises = assets.map(asset => 
            getHistoricalDataAPI(asset.symbol, earliestPurchaseDate, today)
        );
        let allAssetHistoryResults = await Promise.allSettled(historyPromises);

        const isResultValid = (result) => {
            return result.status === 'fulfilled' && result.value && Object.keys(result.value).length > 0;
        };

        const someSucceeded = allAssetHistoryResults.some(isResultValid);

        if (someSucceeded) {
            if (cache.allAssetHistoryResults) {
                allAssetHistoryResults = allAssetHistoryResults.map((result, i) => {
                    if (!isResultValid(result) && cache.allAssetHistoryResults[i]) {
                        return cache.allAssetHistoryResults[i];
                    }
                    return result;
                });
            }
            cache.allAssetHistoryResults = allAssetHistoryResults;
            console.log("allAssetHistoryResults added to cache:")
            console.log(cache.allAssetHistoryResults);
        } else if (cache.allAssetHistoryResults) {
            allAssetHistoryResults = cache.allAssetHistoryResults;
            console.log("allAssetHistoryResults from cache:");
            console.log(allAssetHistoryResults);
        }

        let msciRawData;
        try {
            msciRawData = await getMsciData(earliestPurchaseDate);
            if (msciRawData == null){
                msciRawData = cache.msciRawData || null;
                console.log("msciRawData from cache:");
                console.log(msciRawData);
            }
            else {
                cache.msciRawData = msciRawData;
                console.log("msciRawData added to cache:");
                console.log(msciRawData);
            }
        } catch (e) {
            console.warn("Could not fetch MSCI data.", e);
            msciRawData = cache.msciRawData || null;
            console.log("msciRawData from cache:");
            console.log(msciRawData);
        }

        const assetPriceMap = new Map();
        assets.forEach((asset, i) => {
            const result = allAssetHistoryResults[i];
            let history = null;
            if (result != null) {
                history = result.value;
            } else {
                console.warn(`Failed to get history for ${asset.symbol}`);
            }
            assetPriceMap.set(asset.symbol, {
                history: history,
                lastPrice: convertToEUR(asset.purchasePrice, asset.currency, exchangeRates)
            });
        });

        const allDates = new Set();
        allAssetHistoryResults.forEach(result => {
            if (result.status === 'fulfilled' && result.value) {
                Object.keys(result.value).forEach(date => allDates.add(date));
            }
        });
        
        currentTransactions.forEach(t => allDates.add(t.date));

        const sortedDates = Array.from(allDates).sort((a, b) => new Date(a) - new Date(b));

        const portfolioHistory = [];

        for (const date of sortedDates) {
            let dailyValue = 0;
            let dailyCost = 0;

            const currentPositions = {};

            currentTransactions.forEach(t => {
                if (new Date(t.date) <= new Date(date)) {
                    if (!currentPositions[t.symbol]) {
                        currentPositions[t.symbol] = { quantity: 0, totalCost: 0, currency: t.currency, name: t.name };
                    }
                    if (t.type === 'buy') {
                        currentPositions[t.symbol].quantity += t.quantity;
                        currentPositions[t.symbol].totalCost += t.quantity * t.price;
                    } else { // sell
                        const position = currentPositions[t.symbol];
                        if (position.quantity > 0) {
                            const avgCost = position.totalCost / position.quantity;
                            position.totalCost -= avgCost * t.quantity;
                        }
                        position.quantity -= t.quantity;
                    }
                }
            });

            for (const symbol in currentPositions) {
                const position = currentPositions[symbol];
                if (position.quantity > 0) {
                    dailyCost += convertToEUR(position.totalCost, position.currency, exchangeRates);

                    const assetData = assetPriceMap.get(symbol);
                    let currentPrice = assetData.lastPrice;

                    if (assetData.history && assetData.history[date]) {
                        currentPrice = convertToEUR(assetData.history[date], position.currency, exchangeRates);
                        assetData.lastPrice = currentPrice;
                    }
                    
                    dailyValue += currentPrice * position.quantity;
                }
            }

            if (dailyCost > 0) {
                 portfolioHistory.push({
                    date: date,
                    value: dailyValue,
                    cost: dailyCost
                });
            }
        }

        console.log(portfolioHistory);
        console.log(msciRawData);
        
        return { portfolioHistory, msciRawData };
    };

    const refreshData = async () => {
        const newAssets = calculatePositions(transactions, exchangeRates);
        const pricePromises = newAssets.map(asset => getQuoteAPI(asset.symbol));
        const results = await Promise.allSettled(pricePromises);

        results.forEach((result, index) => {
            const asset = newAssets[index];
            if (result.status === 'fulfilled' && result.value && result.value.price) {
                asset.currentPrice = result.value.price;
            } else {
                const oldAsset = portfolioAssets.find(a => a.symbol === asset.symbol);
                if (oldAsset && oldAsset.currentPrice) {
                    asset.currentPrice = oldAsset.currentPrice;
                }
            }
        });

        portfolioAssets = newAssets;

        let portfolioHistory, msciRawData;
        try {
            const historyResult = await rebuildPortfolioHistory(transactions);
            portfolioHistory = historyResult.portfolioHistory;
            msciRawData = historyResult.msciRawData;
        } catch (error) {
            console.error("Failed to rebuild portfolio history:", error);
            portfolioHistory = cache.portfolioHistory || [];
            msciRawData = cache.msciRawData || null;
        }

        // Update cache
        cache.portfolioAssets = portfolioAssets;
        cache.transactions = transactions;
        cache.portfolioHistory = portfolioHistory;
        cache.msciRawData = msciRawData;

        if (home && (window.location.hash === '#home' || window.location.hash === '')) {
            home.updateView(portfolioAssets, portfolioHistory, msciRawData, transactions);
        }

        const allPricesFetched = results.every(r => r.status === 'fulfilled' && r.value && r.value.price);

        if (!allPricesFetched && portfolioAssets.length > 0) {
            console.warn('Could not fetch all asset prices. Header data will not be updated.');
            return;
        }

        let totalValue = 0;
        let totalCost = 0;
        portfolioAssets.forEach(asset => {
            const purchaseValue = convertToEUR(asset.purchasePrice, asset.currency, exchangeRates);
            const currentValue = convertToEUR(asset.currentPrice, asset.currency, exchangeRates);
            totalValue += currentValue * asset.quantity;
            totalCost += purchaseValue * asset.quantity;
        });

        const totalGainLoss = totalValue - totalCost;

        cache.totalValue = totalValue;
        cache.totalCost = totalCost;
        cache.totalGainLoss = totalGainLoss;

        header.updateHeader(cache);
    };

    const router = async () => {
        const hash = window.location.hash || '#home';
        pageContent.innerHTML = '';
        navHome.classList.remove('active');
        navTransactions.classList.remove('active');
        navAnalysis.classList.remove('active');
        home = null;

        if (hash === '#home') {
            navHome.classList.add('active');
            pageTitle.textContent = 'Portfolio Overview';
            pageContent.innerHTML = `
                <div id="chart-container" class="card chart-container">
                    <canvas id="portfolio-chart"></canvas>
                </div>
                <div class="card">
                    <h2>Positions</h2>
                    <div id="positions-list"></div>
                </div>
                <div class="card">
                    <h2>Yearly Performance</h2>
                    <div id="yearly-performance"></div>
                </div>
            `;
            home = renderHome(transactions, exchangeRates);
        } else if (hash === '#transactions') {
            navTransactions.classList.add('active');
            pageTitle.textContent = 'Transactions';
            pageContent.innerHTML = `
                <div class="card">
                    <h2>Add Transaction</h2>
                    <form id="add-transaction-form">
                        <div id="transaction-type-container">
                            <label for="transaction-type">Transaction Type:</label>
                            <select id="transaction-type">
                                <option value="buy">Buy</option>
                                <option value="sell">Sell</option>
                            </select>
                        </div>
                        <div id="asset-search-container">
                            <input type="text" id="asset-search" placeholder="Search for an asset" autocomplete="off" required>
                            <input type="text" inputmode="numeric" pattern="[0-9]*.[0-9]*" id="asset-quantity" placeholder="Quantity" required>
                            <input type="text" inputmode="numeric" pattern="[0-9]*.[0-9]*" id="purchase-price" placeholder="Price per unit">
                            <input type="date" id="purchase-date">
                            <button type="submit" id="add-transaction-button" disabled>Add Transaction</button>
                            <p id="add-transaction-error" class="error"></p>
                        </div>
                        <div id="search-results" class="hidden"></div>
                    </form>
                </div>
                <div class="card">
                    <h2>All Transactions</h2>
                    <div id="transactions-list"></div>
                </div>
            `;
            renderTransactions(transactions, onTransactionAdded);
        } else if (hash === '#analysis') {
            navAnalysis.classList.add('active');
            pageTitle.textContent = 'Market Analysis';
            pageContent.innerHTML = `
                <div class="card">
                    <h2>Household Equity to GDP Ratio (like Buffett Indicator)</h2>
                    <div id="buffett-indicator-chart-container" class="chart-container">
                        <canvas id="buffett-indicator-chart"></canvas>
                    </div>
                </div>
                <div class="card">
                    <h2>Fed Balance Sheet YoY % Change</h2>
                    <div id="fed-balance-sheet-chart-container" class="chart-container">
                        <canvas id="fed-balance-sheet-chart"></canvas>
                    </div>
                </div>
                <div class="card">
                    <h2>Advance/Decline Line (RSP/SPY Ratio)</h2>
                    <div id="ad-line-chart-container" class="chart-container">
                        <canvas id="ad-line-chart"></canvas>
                    </div>
                </div>
                <div class="card">
                    <h2>Inverse Yield Curve (10Y-2Y)</h2>
                    <div id="yield-curve-chart-container" class="chart-container">
                        <canvas id="yield-curve-chart"></canvas>
                    </div>
                </div>
                <div class="card">
                    <h2>Margin Debt Acceleration (vs. S&P 500)</h2>
                    <div id="margin-debt-chart-container" class="chart-container">
                        <canvas id="margin-debt-chart"></canvas>
                    </div>
                </div>
                <div class="card">
                    <h2>Federal Funds Effective Rate</h2>
                    <div id="fed-funds-rate-chart-container" class="chart-container">
                        <canvas id="fed-funds-rate-chart"></canvas>
                    </div>
                </div>
            `;
            try {
                const response = await fetch('/api/config');
                const apiKeys = await response.json();
                renderAnalysis(apiKeys);
            } catch (error) {
                console.error('Error loading config.json:', error);
                renderAnalysis({}); // Render analysis with empty keys
            }
        }

        await refreshData();
    };

    window.addEventListener('hashchange', router);

    const init = () => {
        renderLogin(onLogin);
    };

    init();
};