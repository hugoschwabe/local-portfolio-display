import express from 'express';
import fetch from 'node-fetch';
import path from 'path';
import { fileURLToPath } from 'url';
import Database from 'better-sqlite3';

const app = express();
const PORT = process.env.PORT || 8080;

// Initialize Database
const db = new Database('portfolio.db');
db.exec(`
    CREATE TABLE IF NOT EXISTS portfolio (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data TEXT NOT NULL
    );
`);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(express.json()); // Middleware to parse JSON bodies

// API routes
app.get('/api/transactions', (req, res) => {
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
    }
});

app.post('/api/transactions', (req, res) => {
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
    }
});

// Proxy route
app.get('/proxy', async (req, res) => {
  const targetUrl = req.query.url;
  if (!targetUrl) return res.status(400).send('Missing URL parameter');

  try {
    const response = await fetch(targetUrl, {
      headers: {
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