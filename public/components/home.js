import { formatCurrency, getHistoricalDataAPI, convertToEUR } from './shared.js';

export const renderHome = (transactions, exchangeRates, cache) => {
    const positionsList = document.getElementById('positions-list');
    const chartCanvas = document.getElementById('portfolio-chart');
    const yearlyPerformanceContainer = document.getElementById('yearly-performance');
    let portfolioChart;
    let chartPeriod = 'ytd'; // 'day', 'week', 'month', 'year', 'ytd', 'all'
    let compareMsci = false;

    const chartOptionsButtons = {
        day: document.getElementById('chart-day'),
        week: document.getElementById('chart-week'),
        month: document.getElementById('chart-month'),
        year: document.getElementById('chart-year'),
        ytd: document.getElementById('chart-ytd'),
        all: document.getElementById('chart-all'),
    };
    const compareMsciCheckbox = document.getElementById('compare-msci');

    const updateChartOptionsUI = () => {
        for (const period in chartOptionsButtons) {
            chartOptionsButtons[period].classList.toggle('active', period === chartPeriod);
        }
        compareMsciCheckbox.classList.toggle('active', compareMsci);
    };

    const setChartPeriod = (period) => {
        chartPeriod = period;
        updateChartOptionsUI();
        renderChart(getFilteredHistory(), false);
    };

    const toggleCompareMsci = () => {
        compareMsci = !compareMsci;
        updateChartOptionsUI();
        renderChart(getFilteredHistory(), false);
    };

    chartOptionsButtons.day.addEventListener('click', () => setChartPeriod('day'));
    chartOptionsButtons.week.addEventListener('click', () => setChartPeriod('week'));
    chartOptionsButtons.month.addEventListener('click', () => setChartPeriod('month'));
    chartOptionsButtons.year.addEventListener('click', () => setChartPeriod('year'));
    chartOptionsButtons.ytd.addEventListener('click', () => setChartPeriod('ytd'));
    chartOptionsButtons.all.addEventListener('click', () => setChartPeriod('all'));
    compareMsciCheckbox.addEventListener('click', toggleCompareMsci);


    const calculatePositions = (currentTransactions) => {
        const positions = {};
        currentTransactions.forEach(t => {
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
                <div style="text-align: right;">Change</div>
                <div style="text-align: right;">Performance</div>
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

    const rebuildPortfolioHistory = async (currentTransactions) => {
        const assets = calculatePositions(currentTransactions);
        if (assets.length === 0) {
            return { portfolioHistory: [], msciHistory: [] };
        }

        const today = new Date().toISOString().split('T')[0];
        const earliestPurchaseDate = currentTransactions.reduce((earliest, t) => {
            return new Date(t.date) < new Date(earliest) ? t.date : earliest;
        }, today);

        const allAssetHistory = await Promise.all(assets.map(asset => 
            getHistoricalDataAPI(asset.symbol, earliestPurchaseDate, today)
        ));

        const msciRawData = await getMsciData(earliestPurchaseDate);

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
        
        currentTransactions.forEach(t => allDates.add(t.date));
        if(msciRawData) {
            Object.keys(msciRawData).forEach(date => allDates.add(date));
        }

        const sortedDates = Array.from(allDates).sort((a, b) => new Date(a) - new Date(b));

        const portfolioHistory = [];
        const msciHistory = [];
        let lastMsciValue = 0;
        let msciShares = 0;
        const dailyCashFlows = new Map();

        currentTransactions.forEach(t => {
            const amount = convertToEUR(t.quantity * t.price, t.currency, exchangeRates);
            const flow = t.type === 'buy' ? amount : -amount;
            dailyCashFlows.set(t.date, (dailyCashFlows.get(t.date) || 0) + flow);
        });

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

            // MSCI Calculation
            if (msciRawData) {
                const msciValueForDate = msciRawData[date];
                if (msciValueForDate) {
                    lastMsciValue = msciValueForDate;
                }

                const cashFlow = dailyCashFlows.get(date) || 0;

                if (lastMsciValue > 0) {
                    msciShares += cashFlow / lastMsciValue;
                }
                
                const msciValue = msciShares * lastMsciValue;
                const msciCost = (msciHistory.length > 0 ? msciHistory[msciHistory.length - 1].cost : 0) + cashFlow;

                if (msciCost > 0) {
                    msciHistory.push({
                        date: date,
                        value: msciValue,
                        cost: msciCost
                    });
                }
            }
        }
        cache.portfolioHistory = portfolioHistory;
        cache.msciHistory = msciHistory;
        if (portfolioHistory.length > 0) {
            cache.totalCost = portfolioHistory[portfolioHistory.length - 1].cost;
        } else {
            cache.totalCost = 0;
        }
        
        return { portfolioHistory: cache.portfolioHistory, msciHistory: cache.msciHistory };
    };

    const renderYearlyPerformance = (history, currentTransactions) => {
        const yearlyPerformanceContainer = document.getElementById('yearly-performance');
        yearlyPerformanceContainer.innerHTML = '';

        if (history.length === 0) {
            yearlyPerformanceContainer.innerHTML = '<p style="text-align: center; opacity: 0.7;">No historical data to analyze.</p>';
            return;
        }

        const msciHistory = cache.msciHistory || [];

        const calculateYearlyReturn = (year, externalCashFlows, history, msciHistory) => {
            const getPointOnDate = (date, history) => {
                const dateStr = date.toISOString().split('T')[0];
                let bestPoint = null;
                for (let i = history.length - 1; i >= 0; i--) {
                    if (history[i].date <= dateStr) {
                        bestPoint = history[i];
                        break;
                    }
                }
                return bestPoint || { value: 0, cost: 0 };
            };

            const startPoint = getPointOnDate(new Date(year, 0, 0), history);
            const endPoint = getPointOnDate(new Date(year, 11, 31), history);

            const netCashFlow = externalCashFlows.reduce((sum, flow) => sum + flow.amount, 0);
            const gainLoss = (endPoint.value - startPoint.value) - netCashFlow;

            const msciStartPoint = getPointOnDate(new Date(year, 0, 0), msciHistory);
            const msciEndPoint = getPointOnDate(new Date(year, 12, 31), msciHistory);
            const msciGain = (msciEndPoint.value - msciEndPoint.cost) - (msciStartPoint.value - msciStartPoint.cost);

            let roi = 0;
            if (msciGain !== 0) {
                roi = (gainLoss - msciGain) / Math.abs(msciGain) * 100;
            } else {
                if (gainLoss > 0) {
                    roi = 100;
                } else if (gainLoss < 0) {
                    roi = -100;
                }
            }

            const startDate = new Date(year, 0, 1);
            const totalDays = (new Date(year, 12, 31) - startDate) / (1000 * 60 * 60 * 24) + 1;
            let weightedCashFlowSum = 0;
            for (const flow of externalCashFlows) {
                const flowDate = new Date(flow.date);
                const daysIn = (flowDate - startDate) / (1000 * 60 * 60 * 24);
                const weight = (totalDays - daysIn) / totalDays;
                weightedCashFlowSum += flow.amount * weight;
            }
            const averageCapital = startPoint.value + weightedCashFlowSum;

            return { roi, gainLoss, msciGain, averageCapital };
        };

        const performanceByYear = {};
        for (const point of history) {
            const year = new Date(point.date).getFullYear();
            if (!performanceByYear[year]) {
                performanceByYear[year] = [];
            }
            performanceByYear[year].push(point);
        }

        const header = document.createElement('div');
        header.className = 'yearly-performance-header';
        header.innerHTML = `
            <div style="text-align: left;">Year</div>
            <div style="text-align: right;">Avg. Capital</div>
            <div style="text-align: right;">Change</div>
            <div style="text-align: right;">MSCI World</div>
            <div style="text-align: right;">Outperformance</div>
        `;
        yearlyPerformanceContainer.appendChild(header);

        const sortedYears = Object.keys(performanceByYear).sort();

        for (const year of sortedYears) {
            const yearTransactions = currentTransactions.filter(t => new Date(t.date).getFullYear() == year);
            const externalCashFlows = yearTransactions.map(t => {
                const amount = convertToEUR(t.quantity * t.price, t.currency, exchangeRates);
                return {
                    date: t.date,
                    amount: t.type === 'buy' ? amount : -amount
                };
            });

            const { roi, gainLoss, msciGain, averageCapital } = calculateYearlyReturn(year, externalCashFlows, history, msciHistory);
            
            const performanceEl = document.createElement('div');
            performanceEl.className = 'yearly-performance-item';
            performanceEl.innerHTML = `
                <div style="text-align: left;">${year}</div>
                <div style="text-align: right;">${formatCurrency(averageCapital)}</div>
                <div class="position-gain ${gainLoss >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
                    ${formatCurrency(gainLoss)}
                </div>
                <div class="position-gain ${msciGain >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
                    ${formatCurrency(msciGain)}
                </div>
                <div class="position-gain ${roi >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
                    ${roi.toFixed(2)}%
                </div>
            `;
            yearlyPerformanceContainer.appendChild(performanceEl);
        }

        // Total Performance (Simple Gain/Loss on Total Cost)
        const yearlyGains = sortedYears.map(year => {
            const yearTransactions = currentTransactions.filter(t => new Date(t.date).getFullYear() == year);
            const externalCashFlows = yearTransactions.map(t => {
                const amount = convertToEUR(t.quantity * t.price, t.currency, exchangeRates);
                return {
                    date: t.date,
                    amount: t.type === 'buy' ? amount : -amount
                };
            });
            return calculateYearlyReturn(year, externalCashFlows, history, msciHistory).gainLoss;
        });

        const totalGainLoss = yearlyGains.reduce((a, b) => a + b, 0);
        cache.totalGainLoss = totalGainLoss;
        console.log(`chained gain: ${totalGainLoss}`)

        const finalPoint = history[history.length - 1];
        console.log(`direct gain: ${finalPoint.value - finalPoint.cost}`);


        const totalMsciGain = msciHistory.length > 0 ? msciHistory[msciHistory.length - 1].value - msciHistory[msciHistory.length - 1].cost : 0;
        
        let totalRoi = 0;
        if (totalMsciGain !== 0) {
            totalRoi = (totalGainLoss - totalMsciGain) / Math.abs(totalMsciGain) * 100;
        } else {
            if (totalGainLoss > 0) {
                totalRoi = 100;
            } else if (totalGainLoss < 0) {
                totalRoi = -100;
            }
        }

        const totalEl = document.createElement('div');
        totalEl.className = 'yearly-performance-item';
        totalEl.style.fontWeight = 'bold';
        totalEl.innerHTML = `
            <div style="text-align: left;">Total</div>
            <div></div>
            <div class="position-gain ${totalGainLoss >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
                ${formatCurrency(totalGainLoss)}
            </div>
            <div class="position-gain ${totalMsciGain >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
                ${formatCurrency(totalMsciGain)}
            </div>
            <div class="position-gain ${totalRoi >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
                ${totalRoi.toFixed(2)}%
            </div>
        `;
        yearlyPerformanceContainer.appendChild(totalEl);
    };

    const getFilteredHistory = () => {
        const now = new Date();
        let startDate = new Date(0);

        if (chartPeriod !== 'all') {
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            switch (chartPeriod) {
                case 'day':
                    startDate = new Date(today.setDate(today.getDate() - 1));
                    break;
                case 'week':
                    startDate = new Date(today.setDate(today.getDate() - 7));
                    break;
                case 'month':
                    startDate = new Date(today.setMonth(today.getMonth() - 1));
                    break;
                case 'year':
                    startDate = new Date(today.setFullYear(today.getFullYear() - 1));
                    break;
                case 'ytd':
                    startDate = new Date(now.getFullYear(), 0, 1);
                    break;
            }
        }

        return cache.portfolioHistory.filter(h => new Date(h.date) >= startDate);
    };

    const renderChart = async (history, animation = true) => {
        const fullHistory = cache.portfolioHistory;
        const periodHistory = getFilteredHistory();

        if (!periodHistory.length) {
            if (portfolioChart) {
                portfolioChart.data.labels = [];
                portfolioChart.data.datasets = [];
                portfolioChart.update();
            }
            return;
        }

        // Absolute Gain Calculation
        const firstGain = periodHistory[0].value - periodHistory[0].cost;
        const chartData = periodHistory.map(h => (h.value - h.cost) - firstGain);

        // Crosshair Plugin to follow the mouse cursor
        const crosshairPlugin = {
            id: 'crosshair',
            afterEvent: (chart, args) => {
                const { event } = args;
                if (event.type === 'mousemove' && args.inChartArea) {
                    chart.crosshairX = event.x;
                    chart.crosshairY = event.y;
                } else {
                    chart.crosshairX = null;
                    chart.crosshairY = null;
                }
            },
            afterDatasetsDraw: chart => {
                const { ctx, crosshairX, crosshairY, chartArea: { top, bottom, left, right } } = chart;

                if (crosshairX !== null && crosshairY !== null) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.lineWidth = 1;
                    ctx.strokeStyle = 'white';
                    ctx.setLineDash([5, 5]);

                    // Draw vertical line
                    ctx.moveTo(crosshairX, top);
                    ctx.lineTo(crosshairX, bottom);

                    // Draw horizontal line
                    ctx.moveTo(left, crosshairY);
                    ctx.lineTo(right, crosshairY);

                    ctx.stroke();
                    ctx.restore();
                }
            }
        };

        Chart.Tooltip.positioners.cursor = function(elements, eventPosition) {
            return eventPosition;
        };

        const lastValue = chartData.length > 0 ? chartData[chartData.length - 1] : 0;
        const rootStyles = getComputedStyle(document.documentElement);
        const green = rootStyles.getPropertyValue('--green-color').trim();
        const red = rootStyles.getPropertyValue('--red-color').trim();
        let borderColor = 'white';
        if (lastValue > 0) {
            borderColor = green;
        } else if (lastValue < 0) {
            borderColor = red;
        }

        const datasets = [{
            label: 'Portfolio Return',
            data: chartData,
            borderColor: borderColor,
            borderWidth: 2,
            fill: true,
            tension: 0.4,
            pointBackgroundColor: borderColor,
            pointRadius: 0,
            pointHoverRadius: 0,
            pointHoverBackgroundColor: borderColor,
        }];
        
        // MSCI logic
        if (compareMsci) {
            if (cache.msciHistory && cache.msciHistory.length > 0) {
                const msciPeriodHistory = cache.msciHistory.filter(h => {
                    const hDate = new Date(h.date);
                    const startDate = new Date(periodHistory[0].date);
                    return hDate >= startDate;
                });

                if (msciPeriodHistory.length > 0) {
                    const firstMsciGain = msciPeriodHistory[0].value - msciPeriodHistory[0].cost;
                    const msciChartData = msciPeriodHistory.map(h => (h.value - h.cost) - firstMsciGain);

                    datasets.push({
                        label: 'MSCI World',
                        data: msciChartData,
                        borderColor: 'rgb(236, 236, 236)',
                        borderWidth: 2,
                        fill: false,
                        tension: 0.4,
                        pointRadius: 0,
                        spanGaps: true,
                    });
                }
            }
        }

        const ctx = chartCanvas.getContext('2d');
        
        const data = { 
            labels: periodHistory.map(h => h.date),
            datasets: datasets
        };

        const chartOptions = {
            responsive: true,
            maintainAspectRatio: false,
            animation: animation,
            interaction: {
                intersect: false,
                mode: 'index',
            },
            scales: {
                y: {
                    ticks: {
                        color: 'white',
                        callback: function (value) {
                            return formatCurrency(value);
                        }
                    },
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    }
                },
                x: {
                    ticks: {
                        color: 'white',
                        source: 'auto',
                        autoSkip: true,
                        callback: function(value, index, ticks) {
                            const label = this.getLabelForValue(value);
                            const date = new Date(label);
                            const now = new Date();
                            const isFirstMonth = now.getMonth() === 0;

                            switch (chartPeriod) {
                                case 'all':
                                    if (date.getMonth() === 0 && date.getDate() === 1) {
                                        return date.getFullYear();
                                    }
                                    return null;
                                case 'year':
                                    if (date.getDate() === 1) {
                                        return date.toLocaleString('default', { month: 'short' });
                                    }
                                    return null;
                                case 'ytd':
                                    if (isFirstMonth) {
                                        return date.getDate();
                                    } else {
                                        if (date.getDate() === 1) {
                                            return date.toLocaleString('default', { month: 'short' });
                                        }
                                        return null;
                                    }
                                case 'month':
                                    return date.getDate();
                                case 'week':
                                    return date.toLocaleString('default', { weekday: 'short' });
                                case 'day':
                                    return date.getHours() + ':00';
                                default:
                                    return label;
                            }
                        }
                    },
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    }
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    position: 'cursor', // Use our new custom positioner
                    displayColors: false,
                    callbacks: {
                        title: function(context) {
                            return periodHistory[context[0].dataIndex].date;
                        },
                        label: function (context) {
                            let label = context.dataset.label || '';
                            if (label) {
                                label += ': ';
                            }
                            if (context.parsed.y !== null) {
                                label += formatCurrency(context.parsed.y);
                            }
                            return label;
                        }
                    }
                }
            },
            segment: {
                borderColor: ctx => {
                    if (ctx.datasetIndex === 0) {
                        const y0 = ctx.p0.parsed.y;
                        const y1 = ctx.p1.parsed.y;

                        if (y0 * y1 < 0) {
                            const gradient = ctx.chart.ctx.createLinearGradient(ctx.p0.x, ctx.p0.y, ctx.p1.x, ctx.p1.y);
                            const t = -y0 / (y1 - y0);
                            const color0 = y0 < 0 ? red : green;
                            const color1 = y1 < 0 ? red : green;
                            const t_safe = Math.max(0, Math.min(1, t));

                            gradient.addColorStop(0, color0);
                            gradient.addColorStop(t_safe, color0);
                            gradient.addColorStop(t_safe, color1);
                            gradient.addColorStop(1, color1);
                            return gradient;
                        } else {
                            return y0 >= 0 ? green : red;
                        }
                    }
                    return undefined;
                },
                backgroundColor: ctx => {
                    if (ctx.datasetIndex === 0) {
                        const y0 = ctx.p0.parsed.y;
                        const bg_green = 'rgba(50, 205, 50, 0.05)';
                        const bg_red = 'rgba(220, 20, 60, 0.05)';
                        return y0 >= 0 ? bg_green : bg_red;
                    }
                    return undefined;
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
                options: chartOptions,
                plugins: [crosshairPlugin]
            });
        }
    };

    const getMsciData = async (startDate) => {
        const today = new Date();
        const msciRawData = await getHistoricalDataAPI('URTH', startDate, today.toISOString().split('T')[0]);

        if (!msciRawData || Object.keys(msciRawData).length === 0) {
            return null;
        }
        
        return msciRawData;
    };

    const updateView = async (assets, currentTransactions) => {
        renderPositions(assets);
        const { portfolioHistory, msciHistory } = await rebuildPortfolioHistory(currentTransactions);
        cache.portfolioHistory = portfolioHistory;
        cache.msciHistory = msciHistory;
        renderChart(portfolioHistory, false);
        renderYearlyPerformance(portfolioHistory, currentTransactions);
        updateChartOptionsUI();
    };

    return { updateView };
};