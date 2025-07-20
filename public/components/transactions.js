import { formatCurrency, searchAssetsAPI, getQuoteAPI, saveData } from './shared.js';

export const renderTransactions = (transactions, onTransactionAdded) => {
    const addTransactionForm = document.getElementById('add-transaction-form');
    const transactionTypeInput = document.getElementById('transaction-type');
    const assetSearchInput = document.getElementById('asset-search');
    const searchResultsContainer = document.getElementById('search-results');
    const addTransactionButton = document.getElementById('add-transaction-button');
    const addTransactionError = document.getElementById('add-transaction-error');
    const transactionsList = document.getElementById('transactions-list');
    let selectedAsset = null;

    const calculatePositions = () => {
        const positions = {};
        transactions.forEach(t => {
            if (!positions[t.symbol]) {
                positions[t.symbol] = { 
                    symbol: t.symbol, 
                    name: t.name, 
                    quantity: 0, 
                    totalCost: 0, 
                    currency: t.currency 
                };
            }
            const position = positions[t.symbol];
            if (t.type === 'buy') {
                position.quantity += t.quantity;
                position.totalCost += t.quantity * t.price;
            } else { // sell
                position.quantity -= t.quantity;
            }
        });

        return Object.values(positions).filter(p => p.quantity > 0).map(p => {
            return { ...p, purchasePrice: p.totalCost / p.quantity };
        });
    };

    const renderAllTransactions = () => {
        transactionsList.innerHTML = '';

        if (transactions.length === 0) {
            transactionsList.innerHTML = '<p style="text-align: center; opacity: 0.7;">No transactions yet.</p>';
            return;
        }

        const header = document.createElement('div');
        header.className = 'transaction-header';
        header.innerHTML = `
            <div>Date</div>
            <div>Type</div>
            <div>Asset</div>
            <div style="text-align: right;">Quantity</div>
            <div style="text-align: right;">Price</div>
            <div style="text-align: right;">Total</div>
        `;
        transactionsList.appendChild(header);

        // Sort by date descending (most recent first)
        const sorted = [...transactions].sort((a, b) => new Date(b.date) - new Date(a.date));

        sorted.forEach(t => {
            const transactionEl = document.createElement('div');
            transactionEl.className = `transaction-item ${t.type}`;
            transactionEl.innerHTML = `
                <div>${t.date}</div>
                <div>${t.type.charAt(0).toUpperCase() + t.type.slice(1)}</div>
                <div>${t.name} (${t.symbol})</div>
                <div style="text-align: right;">${t.quantity.toFixed(6)}</div>
                <div style="text-align: right;">${formatCurrency(t.price)}</div>
                <div style="text-align: right;">${formatCurrency(t.quantity * t.price)}</div>
            `;
            transactionsList.appendChild(transactionEl);
        });
    };


    const debounce = (func, delay) => {
        let timeout;
        return (...args) => {
            clearTimeout(timeout);
            timeout = setTimeout(() => func.apply(this, args), delay);
        };
    };

    const handleSearch = async (query) => {
        if (!query) {
            searchResultsContainer.classList.add('hidden');
            return;
        }
        try {
            const results = await searchAssetsAPI(query);
            searchResultsContainer.innerHTML = '';
            if (results.length > 0) {
                results.forEach(asset => {
                    const item = document.createElement('div');
                    item.className = 'search-item';
                    item.textContent = `${asset.symbol} `;
                    const nameSpan = document.createElement('span');
                    nameSpan.textContent = asset.shortname;
                    item.appendChild(nameSpan);

                    item.addEventListener('click', () => {
                        selectedAsset = { symbol: asset.symbol, name: asset.shortname };
                        assetSearchInput.value = `${asset.shortname} (${asset.symbol})`;
                        searchResultsContainer.classList.add('hidden');
                        addTransactionButton.disabled = false;
                    });
                    searchResultsContainer.appendChild(item);
                });
                searchResultsContainer.classList.remove('hidden');
            } else {
                searchResultsContainer.classList.add('hidden');
            }
        } catch (error) {
            addTransactionError.textContent = error.message;
        }
    };

    assetSearchInput.addEventListener('input', debounce((e) => {
        handleSearch(e.target.value)
    }, 300));
    
    assetSearchInput.addEventListener('change', () => {
        selectedAsset = null;
        addTransactionButton.disabled = true;
    });

    addTransactionForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!selectedAsset) {
            addTransactionError.textContent = 'Please select a valid asset from the search results.';
            return;
        }

        const type = transactionTypeInput.value;
        const quantity = parseFloat(document.getElementById('asset-quantity').value);
        const price = parseFloat(document.getElementById('purchase-price').value);
        const date = document.getElementById('purchase-date').value;

        if (type === 'sell') {
            const positions = calculatePositions();
            const position = positions.find(p => p.symbol === selectedAsset.symbol);
            if (!position || position.quantity < quantity) {
                addTransactionError.textContent = `Not enough ${selectedAsset.symbol} to sell.`;
                return;
            }
        }
        
        const quote = await getQuoteAPI(selectedAsset.symbol);
        if (!quote) {
            addTransactionError.textContent = `Could not fetch price for ${selectedAsset.symbol}.`;
            return;
        }

        const newTransaction = {
            type,
            symbol: selectedAsset.symbol,
            name: selectedAsset.name,
            quantity,
            price,
            date,
            currency: quote.currency
        };

        onTransactionAdded(newTransaction);

		addTransactionError.textContent = '';
        addTransactionForm.reset();
        assetSearchInput.value = '';
        searchResultsContainer.classList.add('hidden');
        selectedAsset = null;
        addTransactionButton.disabled = true;
    });

    renderAllTransactions();
};