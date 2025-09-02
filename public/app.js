import { renderLogin } from './components/login.js';
import { renderHeader } from './components/header.js';
import { renderHome } from './components/home.js';
import { renderTransactions } from './components/transactions.js';
import { getExchangeRatesAPI, saveData, calculatePositions, getQuoteAPI } from './components/shared.js';

export const App = () => {
    const app = document.getElementById('app');
    const lockScreen = document.getElementById('lock-screen');
    const pageContent = document.getElementById('page-content');
    const navHome = document.getElementById('nav-home');
    const navTransactions = document.getElementById('nav-transactions');
    const navRefreshButton = document.getElementById('refresh-prices-button');
    const navLockButton = document.getElementById('lock-app-button');
    const pageTitle = document.getElementById('page-title');

    let encryptionKey;
    let transactions = [];
    let exchangeRates = { EUR: 1 };
    let header, home;
    let cache = {};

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
        app.classList.add('hidden');
        lockScreen.classList.remove('hidden');
    };

    const onTransactionAdded = (newTransaction) => {
        transactions.push(newTransaction);
        saveData(encryptionKey, transactions);
        cache = {}; // Clear cache
        window.location.hash = '#home';
        router();
    };

    const refreshData = async () => {
        const assets = calculatePositions(transactions, exchangeRates);
        const pricePromises = assets.map(asset => getQuoteAPI(asset.symbol));
        const results = await Promise.all(pricePromises);

        results.forEach((quote, index) => {
            if (quote && quote.price) {
                assets[index].currentPrice = quote.price;
            }
        });

        if (window.location.hash === '#home' || window.location.hash === '') {
            await home.updateView(assets, transactions);
        }

        const totalValue = assets.reduce((total, asset) => total + (asset.currentPrice || asset.purchasePrice) * asset.quantity, 0);
        cache.totalValue = totalValue;

        if (cache.portfolioHistory && cache.portfolioHistory.length > 0) {
            const lastHistoryPoint = cache.portfolioHistory[cache.portfolioHistory.length - 1];
            lastHistoryPoint.value = totalValue;
        } else {
            cache.totalGainLoss = 0;
        }

        header.updateHeader(cache);
    };

    const router = async () => {
        const hash = window.location.hash || '#home';
        pageContent.innerHTML = '';
        navHome.classList.remove('active');
        navTransactions.classList.remove('active');

        if (hash === '#home') {
            navHome.classList.add('active');
            pageTitle.textContent = 'Portfolio Overview';
            pageContent.innerHTML = `
                <div class="card chart-container">
                    <div class="chart-options">
                        <button id="chart-day">1D</button>
                        <button id="chart-week">1W</button>
                        <button id="chart-month">1M</button>
                        <button id="chart-year">1Y</button>
                        <button id="chart-ytd" class="active">YTD</button>
                        <button id="chart-all">All</button>
                        <button id="compare-msci">Compare vs MSCI World</button>
                    </div>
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
            home = renderHome(transactions, exchangeRates, cache);
            await refreshData();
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
        }
    };

    window.addEventListener('hashchange', router);

    const init = () => {
        renderLogin(onLogin);
    };

    init();
};