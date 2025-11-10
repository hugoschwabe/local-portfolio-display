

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
        const response = await fetch(`/api/yahoo/search?query=${encodeURIComponent(query)}`);
        if (!response.ok) {
            throw new Error('Failed to search assets');
        }
        return await response.json();
    } catch (error) {
        console.error('Failed to search assets:', error);
        throw new Error('Could not fetch search results.');
    }
};

export const getQuoteAPI = async (symbol) => {
    try {
        const response = await fetch(`/api/yahoo/quote?symbol=${encodeURIComponent(symbol)}`);
        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(errorText || 'No price data available for this symbol.');
        }
        return await response.json();
    } catch (error) {
        console.error(`Failed to get quote for ${symbol}: ${error.message}`);
        return null;
    }
};

export const getAssetDetailsAPI = async (symbol) => {
    try {
        const response = await fetch(`/api/yahoo/summary?symbol=${encodeURIComponent(symbol)}`);
        if (!response.ok) {
            throw new Error('Failed to get asset details');
        }
        return await response.json();
    } catch (error) {
        console.error(`Failed to get asset details for ${symbol}: ${error.message}`);
        return null;
    }
};

export const getHistoricalDataAPI = async (symbol, from, to) => {
    try {
        const response = await fetch(`/api/yahoo/historical?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${to}`);
        if (!response.ok) {
            throw new Error('Failed to get historical data');
        }
        return await response.json();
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
    const locale = 'de-DE';
    const currency = 'EUR';
    
    if (typeof amount !== 'number' || !isFinite(amount)) {
        return new Intl.NumberFormat(locale, { style: 'currency', currency: currency }).format(0);
    }

    const absAmount = Math.abs(amount);
    let value;
    let suffix = '';

    if (absAmount >= 1e12) {
        value = amount / 1e12;
        suffix = ' T €';
    } else if (absAmount >= 1e9) {
        value = amount / 1e9;
        suffix = ' B €';
    } else if (absAmount >= 1e6) {
        value = amount / 1e6;
        suffix = ' M €';
    } else {
        return new Intl.NumberFormat(locale, { style: 'currency', currency: currency }).format(amount);
    }

    // Format number with up to 2 decimal places, but only if needed
    const numberFormatter = new Intl.NumberFormat(locale, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    });

    return numberFormatter.format(value) + suffix;
};