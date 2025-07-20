import { renderLogin } from './components/login.js';
import { renderHeader } from './components/header.js';
import { renderHome } from './components/home.js';
import { renderTransactions } from './components/transactions.js';
import { getExchangeRatesAPI, saveData } from './components/shared.js';

document.addEventListener('DOMContentLoaded', () => {
    const app = document.getElementById('app');
    const lockScreen = document.getElementById('lock-screen');
    const pageContent = document.getElementById('page-content');
    const navHome = document.getElementById('nav-home');
    const navTransactions = document.getElementById('nav-transactions');
    const pageTitle = document.getElementById('page-title');

    let encryptionKey;
    let transactions = [];
    let exchangeRates = { EUR: 1 };
    let header, home;

    const onLogin = (key, initialTransactions) => {
        encryptionKey = key;
        transactions = initialTransactions;
        lockScreen.classList.add('hidden');
        app.classList.remove('hidden');
        header = renderHeader(transactions, onLock);
        home = renderHome(transactions, exchangeRates);
        router();
    };

    const onLock = () => {
        encryptionKey = null;
        transactions = [];
        app.classList.add('hidden');
        lockScreen.classList.remove('hidden');
    };

    const onTransactionAdded = (newTransaction) => {
        transactions.push(newTransaction);
        saveData(encryptionKey, transactions);
        router();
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
            const { refreshAllPrices, calculatePositions } = renderHome(transactions, exchangeRates);
            const assets = calculatePositions();
            header.updateHeader(assets);
            await refreshAllPrices(header.updateHeader);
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

    const init = async () => {
        exchangeRates = await getExchangeRatesAPI();
        renderLogin(onLogin);
    };

    init();
});