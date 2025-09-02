export const getSalt = () => {
    let salt = localStorage.getItem('portfolio_salt');
    if (!salt) {
        salt = btoa(String.fromCharCode.apply(null, window.crypto.getRandomValues(new Uint8Array(16))));
        localStorage.setItem('portfolio_salt', salt);
    }
    return salt;
};

export const strToBuffer = (str) => new TextEncoder().encode(str);
export const bufferToStr = (buf) => new TextDecoder().decode(buf);

export const deriveKey = async (password, salt) => {
    const keyMaterial = await window.crypto.subtle.importKey(
        'raw', strToBuffer(password), { name: 'PBKDF2' }, false, ['deriveKey']
    );
    return window.crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: strToBuffer(salt), iterations: 100000, hash: 'SHA-256' },
        keyMaterial, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']
    );
};

export const encryptData = async (key, data) => {
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await window.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: iv },
        key, strToBuffer(JSON.stringify(data))
    );
    return {
        ct: btoa(String.fromCharCode.apply(null, new Uint8Array(encrypted))),
        iv: btoa(String.fromCharCode.apply(null, iv)),
    };
};

export const decryptData = async (key, encryptedPayload) => {
    try {
        const ciphertext = atob(encryptedPayload.ct).split('').map(c => c.charCodeAt(0));
        const iv = atob(encryptedPayload.iv).split('').map(c => c.charCodeAt(0));
        const decrypted = await window.crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: new Uint8Array(iv) },
            key, new Uint8Array(ciphertext)
        );
        return JSON.parse(bufferToStr(decrypted));
    } catch (e) {
        console.error("Decryption failed:", e);
        return null;
    }
};

export const saveData = async (encryptionKey, transactions) => {
    if (!encryptionKey) return;
    const dataToSave = { transactions };
    const encryptedData = await encryptData(encryptionKey, dataToSave);
    await fetch('/api/transactions', {
        method: 'POST', 
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: encryptedData })
    });
};

export const loadData = async (encryptionKey) => {
    const response = await fetch('/api/transactions');
    const encrypted = await response.json();

    if (!encrypted) {
        return { transactions: [] };
    }
    const data = await decryptData(encryptionKey, encrypted);
    if (data) {
        return data;
    } else {
        throw new Error('Failed to decrypt data. Please check your password.');
    }
};

export const searchAssetsAPI = async (query) => {
    if (!query) return [];
    try {
        const now = new Date().getTime();
        const encodedURL = encodeURIComponent(`https://query1.finance.yahoo.com/v1/finance/search?q=${query}&t=${now}`);
        const response = await fetch(`http://localhost:8080/proxy?url=${encodedURL}`);
        if (!response.ok) throw new Error('Network response was not ok');
        const data = await response.json();
        return data.quotes.filter(q => q.shortname && q.symbol && !q.symbol.includes('=')); // Filter out non-tradable assets
    } catch (error) {
        console.error('Failed to search assets:', error);
        throw new Error('Could not fetch search results.');
    }
};

export const getQuoteAPI = async (symbol) => {
    try {
        const now = new Date().getTime();
        const encodedURL = encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?t=${now}`);
        const response = await fetch(`http://localhost:8080/proxy?url=${encodedURL}`);
        const data = await response.json();

        if (data.chart.error) {
            throw new Error(data.chart.error.description);
        }

        const result = data.chart.result[0];
        const meta = result.meta;

        if (!meta || typeof meta.regularMarketPrice === 'undefined') {
            throw new Error('No price data available for this symbol.');
        }

        return {
            price: meta.regularMarketPrice,
            name: result.meta.exchangeName || symbol,
            symbol: meta.symbol,
            currency: meta.currency
        };
    } catch (error) {
        console.error(`Failed to get quote for ${symbol}: ${error.message}`);
        return null;
    }
};

export const getHistoricalDataAPI = async (symbol, from, to) => {
    try {
        const fromTimestamp = Math.floor(new Date(from).getTime() / 1000);
        const toTimestamp = Math.floor(new Date(to).getTime() / 1000);
        const now = new Date().getTime();
        const encodedURL = encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?period1=${fromTimestamp}&period2=${toTimestamp}&interval=1d&t=${now}`);
        const response = await fetch(`http://localhost:8080/proxy?url=${encodedURL}`);
        const data = await response.json();

        if (data.chart.error) {
            throw new Error(data.chart.error.description);
        }

        const result = data.chart.result[0];
        const timestamps = result.timestamp;
        const prices = result.indicators.quote[0].close;
        
        const historicalData = {};
        timestamps.forEach((ts, i) => {
            const date = new Date(ts * 1000).toISOString().split('T')[0];
            historicalData[date] = prices[i];
        });

        return historicalData;
    } catch (error) {
        console.error(`Failed to get historical data for ${symbol}: ${error.message}`);
        return null;
    }
};

export const getExchangeRatesAPI = async () => {
    try {
        const response = await fetch(`https://api.exchangerate-api.com/v4/latest/USD?t=${new Date().getTime()}`);
        const data = await response.json();
        return data.rates;
    } catch (error) {
        console.error('Failed to get exchange rates:', error);
        return { EUR: 1 };
    }
};

export const convertToEUR = (amount, fromCurrency, exchangeRates) => {
    if (fromCurrency === 'EUR') {
        return amount;
    }
    const rate = exchangeRates[fromCurrency];
    if (rate) {
        return amount / rate * exchangeRates['EUR'];
    } else {
        return amount; // fallback to original amount if rate not found
    }
};

export const calculatePositions = (transactions, exchangeRates) => {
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

export const formatCurrency = (amount) => {
    return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(amount);
};