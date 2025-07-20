import { formatCurrency, getQuoteAPI, getHistoricalDataAPI, convertToEUR } from './shared.js';

export const renderHome = (transactions, exchangeRates) => {
    const positionsList = document.getElementById('positions-list');
    const chartCanvas = document.getElementById('portfolio-chart');
    const yearlyPerformanceContainer = document.getElementById('yearly-performance');
    let portfolioChart;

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

    const renderPositions = (assets) => {
        positionsList.innerHTML = '';
        let totalValue = 0;
        let totalCost = 0;

        if (assets.length === 0) {
            positionsList.innerHTML = '<p style="text-align: center; opacity: 0.7;">No assets added yet.</p>';
        } else {
            const header = document.createElement('div');
            header.className = 'position-header';
            header.innerHTML = `
                <div>Asset</div>
                <div style="text-align: right;">Current Price</div>
                <div style="text-align: right;">Total Value</div>
                <div style="text-align: right;">Gain/Loss</div>
                <div style="text-align: right;">Gain/Loss %</div>
            `;
            positionsList.appendChild(header);
        }

        assets.forEach((asset, index) => {
            const purchaseValue = convertToEUR(asset.purchasePrice, asset.currency, exchangeRates);
            const currentValue = convertToEUR(asset.currentPrice || asset.purchasePrice, asset.currency, exchangeRates);
            const totalValueAsset = currentValue * asset.quantity;
            totalValue += totalValueAsset;
            totalCost += purchaseValue * asset.quantity;
            const gainLoss = totalValueAsset - (purchaseValue * asset.quantity);
            const gainLossPercent = (purchaseValue * asset.quantity) > 0 ? (gainLoss / (purchaseValue * asset.quantity)) * 100 : 0;

            const positionEl = document.createElement('div');
            positionEl.className = 'position-item';
            positionEl.dataset.index = index;
            positionEl.innerHTML = `
                <div>
                    <div class="position-name">${asset.name} (${asset.symbol})</div>
                    <div style="opacity: 0.7; font-size: 0.8rem;">${asset.quantity} units @ ${formatCurrency(purchaseValue)}</div>
                </div>
                <div class="position-value">${formatCurrency(currentValue)}</div>
                <div class="position-value">${formatCurrency(totalValueAsset)}</div>
                <div class="position-gain ${gainLoss >= 0 ? 'positive' : 'negative'}">
                    ${formatCurrency(gainLoss)}
                </div>
                <div class="position-gain ${gainLoss >= 0 ? 'positive' : 'negative'}">
                    ${gainLossPercent.toFixed(2)}%
                </div>
            `;
            positionsList.appendChild(positionEl);
        });
    };

    const rebuildPortfolioHistory = async () => {
        const assets = calculatePositions();
        if (assets.length === 0) {
            return [];
        }

        const today = new Date().toISOString().split('T')[0];
        const earliestPurchaseDate = transactions.reduce((earliest, t) => {
            return new Date(t.date) < new Date(earliest) ? t.date : earliest;
        }, today);

        const allAssetHistory = await Promise.all(assets.map(asset => 
            getHistoricalDataAPI(asset.symbol, earliestPurchaseDate, today)
        ));

        const assetPriceMap = new Map();
        assets.forEach((asset, i) => {
            assetPriceMap.set(asset.symbol, {
                history: allAssetHistory[i],
                lastPrice: convertToEUR(asset.purchasePrice, asset.currency, exchangeRates)
            });
        });

        const allDates = new Set();
        allAssetHistory.forEach(assetHistory => {
            if (assetHistory) {
                Object.keys(assetHistory).forEach(date => allDates.add(date));
            }
        });
        
        transactions.forEach(t => allDates.add(t.date));

        const sortedDates = Array.from(allDates).sort((a, b) => new Date(a) - new Date(b));

        const newHistory = [];

        for (const date of sortedDates) {
            let dailyValue = 0;
            let dailyCost = 0;

            const currentPositions = {};

            transactions.forEach(t => {
                if (new Date(t.date) <= new Date(date)) {
                    if (!currentPositions[t.symbol]) {
                        currentPositions[t.symbol] = { quantity: 0, totalCost: 0, currency: t.currency, name: t.name };
                    }
                    if (t.type === 'buy') {
                        currentPositions[t.symbol].quantity += t.quantity;
                        currentPositions[t.symbol].totalCost += t.quantity * t.price;
                    } else {
                        currentPositions[t.symbol].quantity -= t.quantity;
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
                 newHistory.push({
                    date: date,
                    value: dailyValue,
                    cost: dailyCost
                });
            }
        }

        return newHistory;
    };

    const renderYearlyPerformance = (history) => {
        yearlyPerformanceContainer.innerHTML = '';

        if (history.length === 0) {
            yearlyPerformanceContainer.innerHTML = '<p style="text-align: center; opacity: 0.7;">No historical data to analyze.</p>';
            return;
        }

        const performanceByYear = {};
        for (const point of history) {
            const year = new Date(point.date).getFullYear();
            if (!performanceByYear[year]) {
                performanceByYear[year] = [];
            }
            performanceByYear[year].push(point);
        }

        const header = document.createElement('div');
        header.className = 'position-header';
        header.innerHTML = `
            <div>Year</div>
            <div style="text-align: right;">Gain/Loss</div>
            <div style="text-align: right;">Gain/Loss %</div>
        `;
        yearlyPerformanceContainer.appendChild(header);

        let lastYearEndValue = 0;
        let lastYearEndCost = 0;
        const sortedYears = Object.keys(performanceByYear).sort();

        for (const year of sortedYears) {
            const yearHistory = performanceByYear[year];
            
            const startOfYearValue = lastYearEndValue;
            const endOfYearValue = yearHistory[yearHistory.length - 1].value;

            const startOfYearCost = lastYearEndCost;
            const endOfYearCost = yearHistory[yearHistory.length - 1].cost;

            const newCapital = endOfYearCost - startOfYearCost;
            const gainLoss = endOfYearValue - startOfYearValue - newCapital;
            
            let capitalBase = (startOfYearCost + endOfYearCost) / 2;
            if (startOfYearCost === 0) {
                capitalBase = newCapital;
            }

            const gainLossPercent = capitalBase > 0 ? (gainLoss / capitalBase) * 100 : 0;

            const performanceEl = document.createElement('div');
            performanceEl.className = 'position-item';
            performanceEl.innerHTML = `
                <div>${year}</div>
                <div class="position-gain ${gainLoss >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
                    ${formatCurrency(gainLoss)}
                </div>
                <div class="position-gain ${gainLoss >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
                    ${gainLossPercent.toFixed(2)}%
                </div>
            `;
            yearlyPerformanceContainer.appendChild(performanceEl);

            lastYearEndValue = endOfYearValue;
            lastYearEndCost = endOfYearCost;
        }

        const totalGainLoss = lastYearEndValue - lastYearEndCost;
        const totalGainLossPercent = lastYearEndCost > 0 ? (totalGainLoss / lastYearEndCost) * 100 : 0;

        const totalEl = document.createElement('div');
        totalEl.className = 'position-item';
        totalEl.style.fontWeight = 'bold';
        totalEl.innerHTML = `
            <div>Total</div>
            <div class="position-gain ${totalGainLoss >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
                ${formatCurrency(totalGainLoss)}
            </div>
            <div class="position-gain ${totalGainLoss >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
                ${totalGainLossPercent.toFixed(2)}%
            </div>
        `;
        yearlyPerformanceContainer.appendChild(totalEl);
    };

    const renderChart = (history) => {
        const chartData = history.map(h => {
            if (h.cost === 0) return 0;
            return ((h.value - h.cost) / h.cost) * 100;
        });

        const lastValue = chartData.length > 0 ? chartData[chartData.length - 1] : 0;
        const rootStyles = getComputedStyle(document.documentElement);
        const green = rootStyles.getPropertyValue('--green-color').trim()
        const red = rootStyles.getPropertyValue('--red-color').trim()
        let borderColor = 'white';
        if (lastValue > 0) {
            borderColor = green;
        } else if (lastValue < 0) {
            borderColor = red;
        }

        const ctx = chartCanvas.getContext('2d');
        const data = {
            labels: history.map(h => h.date),
            datasets: [{
                label: 'Portfolio Gain/Loss %',
                data: chartData,
                borderColor: borderColor,
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                pointBackgroundColor: borderColor,
                pointRadius: 0,
                pointHoverRadius: 6,
                pointHoverBackgroundColor: borderColor,
            }]
        };

        const chartOptions = {
            responsive: true,
            maintainAspectRatio: false,
            backgroundColor: 'transparent',
            scales: {
                y: {
                    ticks: {
                        color: 'white',
                        callback: function (value) {
                            return value.toFixed(2) + '%';
                        }
                    },
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    }
                },
                x: {
                    ticks: {
                        color: 'white'
                    },
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    }
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function (context) {
                            let label = context.dataset.label || '';
                            if (label) {
                                label += ': ';
                            }
                            if (context.parsed.y !== null) {
                                label += context.parsed.y.toFixed(2) + '%';
                            }
                            return label;
                        }
                    }
                }
            },
            segment: {
                borderColor: ctx => {
                    const y = ctx.p1.parsed.y;
                    return y >= 0 ? green : red;
                },
                backgroundColor: ctx => {
                    const y = ctx.p1.parsed.y;
                    return y >= 0 ? 'rgba(50, 205, 50, 0.05)' : 'rgba(220, 20, 60, 0.05)';
                }
            },
            elements: {
                line: {
                    borderWidth: 2,
                    tension: 0.4
                },
                point: {
                    radius: 0,
                    hoverRadius: 0
                }
            }
        };

        if (portfolioChart) {
            portfolioChart.data = data;
            portfolioChart.options = chartOptions;
            portfolioChart.update();
        } else {
            portfolioChart = new Chart(ctx, {
                type: 'line',
                data: data,
                options: chartOptions
            });
        }
    };

    const refreshAllPrices = async (updateHeader) => {
        const refreshPricesButton = document.getElementById('refresh-prices-button');
        refreshPricesButton.textContent = 'Refreshing...';
        refreshPricesButton.disabled = true;

        const assets = calculatePositions();
        const pricePromises = assets.map(asset => getQuoteAPI(asset.symbol));
        const results = await Promise.all(pricePromises);

        results.forEach((quote, index) => {
            if (quote && quote.price) {
                assets[index].currentPrice = quote.price;
            }
        });

        renderPositions(assets);
        const history = await rebuildPortfolioHistory();
        renderChart(history);
        renderYearlyPerformance(history);
        updateHeader(assets);
        
        refreshPricesButton.textContent = '🔄 Refresh Prices';
        refreshPricesButton.disabled = false;
    };

    return { refreshAllPrices, calculatePositions };
};