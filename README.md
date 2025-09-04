# Asset Display

This is a local portfolio tracker that allows you to monitor your financial assets. The application is designed to be run locally on your machine and provides a simple and effective way to keep track of your investments. It features a password-protected interface to ensure your financial data remains private. The application stores your portfolio data in a local SQLite database and includes a built-in CORS proxy to fetch data from external APIs, enabling you to integrate with various financial data sources.

## Technologies Used

*   **Backend:**
    *   [Node.js](https://nodejs.org/)
    *   [Express.js](https://expressjs.com/)
    *   [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) for the database.
*   **Frontend:**
    *   HTML
    *   CSS
    *   JavaScript

## How to Run

1.  **Install dependencies:**
    ```bash
    npm install
    ```
2.  **Start the server:**
    ```bash
    npm start
    ```
The application will be available at `http://localhost:8080`.
