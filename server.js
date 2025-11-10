import express from 'express';
import fetch from 'node-fetch';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import Database from 'better-sqlite3';
import yahooFinance from 'yahoo-finance2';

const app = express();
const PORT = process.env.PORT || 8080;

let apiKeys = {};
try {
    const configPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'config.json');
    const config = fs.readFileSync(configPath, 'utf8');
    apiKeys = JSON.parse(config);
} catch (err) {
    console.error('Failed to get config for market data:', err);
}

const portfolioDbPath = 'portfolio.db';
const marketsDbPath = 'markets.db';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(express.json()); // Middleware to parse JSON bodies

const fetchFredData = async (seriesId, apiKey) => {
    const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${seriesId}&api_key=${apiKey}&file_type=json&observation_start=1977-01-01`;
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }
    console.log(`Fetching data for ${seriesId}`)
    return await response.json();
};



app.get('/api/market_data/:indicator', async (req, res) => {
    let marketsDb = new Database(marketsDbPath);
    marketsDb.exec(`
        CREATE TABLE IF NOT EXISTS market_data (
            indicator TEXT PRIMARY KEY,
            data TEXT NOT NULL,
            timestamp INTEGER NOT NULL
        );
    `);

    const { indicator } = req.params;
    const now = Date.now();
    const oneHour = 60 * 60 * 1000;

    try {
        // Check cache first
        const stmt = marketsDb.prepare('SELECT * FROM market_data WHERE indicator = ?');
        const cachedData = stmt.get(indicator);

        if (cachedData && (now - cachedData.timestamp < oneHour)) {
            return res.json(JSON.parse(cachedData.data));
        }

        // If cache is stale or doesn't exist, fetch new data
        let newData;
        switch (indicator) {
            case 'buffett_indicator': {
                const marketCapData = await fetchFredData('BOGZ1LM893064105Q', apiKeys.fred);
                const gdpData = await fetchFredData('GDP', apiKeys.fred);
                newData = { marketCapData, gdpData };
                break;
            }
            case 'yield_curve':
                newData = await fetchFredData('T10Y2Y', apiKeys.fred);
                break;
            case 'fed_balance_sheet':
                newData = await fetchFredData('WALCL', apiKeys.fred);
                break;
            case 'margin_debt':
                newData = await fetchFredData('BOGZ1FL663067003Q', apiKeys.fred);
                break;
            case 'fed_funds_rate':
                newData = await fetchFredData('DFF', apiKeys.fred);
                break;
            default:
                return res.status(404).send('Unknown indicator');
        }

        // Store new data in cache
        const upsertStmt = marketsDb.prepare(`
            INSERT INTO market_data (indicator, data, timestamp) VALUES (?, ?, ?)
            ON CONFLICT(indicator) DO UPDATE SET data = excluded.data, timestamp = excluded.timestamp;
        `);
        upsertStmt.run(indicator, JSON.stringify(newData), now);

        res.json(newData);

    } catch (error) {
        console.error(`Failed to get market data for ${indicator}:`, error);
        res.status(500).send(`Failed to get market data for ${indicator}`);
    } finally {
        if (marketsDb && marketsDb.open) {
            marketsDb.close();
        }
    }
});


app.get('/api/config', (req, res) => {
    try {
        const configPath = path.join(__dirname, 'config.json');
        const config = fs.readFileSync(configPath, 'utf8');
        res.json(JSON.parse(config));
    } catch (err) {
        console.error('Failed to get config:', err);
        res.status(500).send('Failed to retrieve config');
    }
});

// API routes
app.get('/api/transactions', (req, res) => {
    let db = new Database(portfolioDbPath);
    db.exec(`
        CREATE TABLE IF NOT EXISTS portfolio (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            data TEXT NOT NULL
        );
    `);
    try {
        const stmt = db.prepare('SELECT data FROM portfolio WHERE id = 1');
        const result = stmt.get();
        if (result) {
            res.json(JSON.parse(result.data));
        } else {
            res.json(null); // No data found
        }
    } catch (err) {
        console.error('Failed to get transactions:', err);
        res.status(500).send('Failed to retrieve portfolio data');
    } finally {
        if (db && db.open) {
            db.close();
        }
    }
});

app.post('/api/transactions', (req, res) => {
    let db = new Database(portfolioDbPath);
    db.exec(`
        CREATE TABLE IF NOT EXISTS portfolio (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            data TEXT NOT NULL
        );
    `);
    try {
        const { data } = req.body;
        if (!data) {
            return res.status(400).send('Missing data payload');
        }
        const stmt = db.prepare(`
            INSERT INTO portfolio (id, data) VALUES (1, ?)
            ON CONFLICT(id) DO UPDATE SET data = excluded.data;
        `);
        stmt.run(JSON.stringify(data));
        res.status(200).send('Portfolio saved successfully');
    } catch (err) {
        console.error('Failed to save transactions:', err);
        res.status(500).send('Failed to save portfolio data');
    } finally {
        if (db && db.open) {
            db.close();
        }
    }
});

// Yahoo Finance API routes
app.get('/api/yahoo/search', async (req, res) => {
    const { query } = req.query;
    if (!query) return res.status(400).send('Missing query parameter');
    try {
        const results = await yahooFinance.search(query);
        res.json(results.quotes.filter(q => q.shortname && q.symbol && !q.symbol.includes('=')));
    } catch (error) {
        console.error('Yahoo search error:', error);
        res.status(500).send('Failed to search assets');
    }
});

app.get('/api/yahoo/quote', async (req, res) => {
    const { symbol } = req.query;
    if (!symbol) return res.status(400).send('Missing symbol parameter');
    try {
        const result = await yahooFinance.quote(symbol);
        if (!result || typeof result.regularMarketPrice === 'undefined') {
            return res.status(404).send('No price data available for this symbol.');
        }
        res.json({
            price: result.regularMarketPrice,
            name: result.shortName || symbol,
            symbol: result.symbol,
            currency: result.currency
        });
    } catch (error) {
        console.error(`Yahoo quote error for ${symbol}:`, error);
        res.status(500).send('Failed to get quote');
    }
});

app.get('/api/yahoo/summary', async (req, res) => {
    const { symbol } = req.query;
    if (!symbol) return res.status(400).send('Missing symbol parameter');
    try {
        const result = await yahooFinance.quoteSummary(symbol, {
            modules: ["price", "summaryDetail", "defaultKeyStatistics", "financialData"]
        });
        res.json({
            ...result.price,
            ...result.summaryDetail,
            ...result.defaultKeyStatistics,
            ...result.financialData
        });
    } catch (error) {
        console.error(`Yahoo summary error for ${symbol}:`, error);
        res.status(500).send('Failed to get asset details');
    }
});

app.get('/api/yahoo/historical', async (req, res) => {
    const { symbol, from, to } = req.query;
    if (!symbol || !from || !to) return res.status(400).send('Missing parameters');
    try {
        const queryOptions = { period1: from, period2: to, interval: '1d' };
        const results = await yahooFinance.historical(symbol, queryOptions);
        const historicalData = results.reduce((acc, cur) => {
            const date = cur.date.toISOString().split('T')[0];
            acc[date] = cur.close;
            return acc;
        }, {});
        res.json(historicalData);
    } catch (error) {
        console.error(`Yahoo historical data error for ${symbol}:`, error);
        res.status(500).send('Failed to get historical data');
    }
});

// Proxy route
app.get('/proxy', async (req, res) => {
  const targetUrl = req.query.url;
  if (!targetUrl) return res.status(400).send('Missing URL parameter');

  try {
    const response = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/58.0.3029.110 Safari/537.36',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache',
        'Expires': '0',
      }
    });
    const contentType = response.headers.get('content-type');
    res.set('Content-Type', contentType);
    const body = await response.text();
    res.send(body);
  } catch (err) {
    console.error('Proxy error:', err);
    res.status(500).send('Proxy fetch failed');
  }
});

app.post('/proxy', async (req, res) => {
  const targetUrl = req.body.url;
  if (!targetUrl) return res.status(400).send('Missing URL in request body');

  try {
    const response = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/58.0.3029.110 Safari/537.36',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache',
        'Expires': '0',
      }
    });
    const contentType = response.headers.get('content-type');
    res.set('Content-Type', contentType);
    const body = await response.text();
    res.send(body);
  } catch (err) {
    console.error('Proxy error:', err);
    res.status(500).send('Proxy fetch failed');
  }
});

// Serve frontend
app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`✅ App and Proxy running at http://localhost:${PORT}`);
});