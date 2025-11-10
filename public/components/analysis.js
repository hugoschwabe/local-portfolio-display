import { getHistoricalDataAPI } from './shared.js';

export const renderAnalysis = (apiKeys) => {
    const fetchMarketData = async (indicator) => {
        try {
            const response = await fetch(`/api/market_data/${indicator}`);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return await response.json();
        } catch (error) {
            console.error(`Error fetching market data for ${indicator}:`, error);
            return null;
        }
    };

    const fetchData = async (url, isProxied = false) => {
        let fetchUrl = url;
        let options = {};
        if (isProxied) {
            fetchUrl = '/proxy';
            options = {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ url: url })
            };
        }
        try {
            const response = await fetch(fetchUrl, options);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return await response.json();
        } catch (error) {
            console.error(`Error fetching data from ${url}:`, error);
            return null;
        }
    };

    const renderChart = (canvasId, chartData, label, yAxisFormatter, additionalPlugins = []) => {
        const ctx = document.getElementById(canvasId).getContext('2d');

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

                    ctx.moveTo(crosshairX, top);
                    ctx.lineTo(crosshairX, bottom);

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

        const rootStyles = getComputedStyle(document.documentElement);
        const green = rootStyles.getPropertyValue('--green-color').trim();
        const red = rootStyles.getPropertyValue('--red-color').trim();

        new Chart(ctx, {
            type: 'line',
            data: {
                labels: chartData.labels,
                datasets: [{
                    label: label,
                    data: chartData.values,
                    borderColor: 'rgba(75, 192, 192, 1)',
                    borderWidth: 2,
                    fill: false,
                    tension: 0.4,
                    pointRadius: 0,
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: false,
                interaction: {
                    intersect: false,
                    mode: 'index',
                },
                scales: {
                    y: {
                        ticks: {
                            color: 'white',
                            callback: yAxisFormatter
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
                        },
                        grid: {
                            color: 'rgba(255, 255, 255, 0.1)'
                        }
                    }
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        position: 'cursor',
                        displayColors: false,
                        callbacks: {
                            title: function(context) {
                                return context[0].label;
                            },
                            label: function (context) {
                                let label = context.dataset.label || '';
                                if (label) {
                                    label += ': ';
                                }
                                if (context.parsed.y !== null) {
                                    label += yAxisFormatter(context.parsed.y);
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
                            const t = Math.abs(y0) / (Math.abs(y0) + Math.abs(y1));
                            gradient.addColorStop(0, y0 < 0 ? red : green);
                            gradient.addColorStop(t, y0 < 0 ? red : green);
                            gradient.addColorStop(t, y1 < 0 ? red : green);
                            gradient.addColorStop(1, y1 < 0 ? red : green);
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
            }
            },
            plugins: [crosshairPlugin, ...additionalPlugins]
        });
    };

    const renderBuffettIndicator = async () => {
        const data = await fetchMarketData('buffett_indicator');
        if (data && data.marketCapData && data.marketCapData.observations && data.gdpData && data.gdpData.observations) {
            const marketCapObs = data.marketCapData.observations;
            const gdpObs = data.gdpData.observations;

            const labels = [];
            const values = [];

            gdpObs.forEach(gdp => {
                const marketCap = marketCapObs.find(mc => mc.date === gdp.date);
                if (marketCap && gdp.value > 0) {
                    const marketCapInBillions = marketCap.value / 1000;
                    labels.push(gdp.date);
                    values.push((marketCapInBillions / gdp.value) * 100);
                }
            });

            renderChart('buffett-indicator-chart', { labels, values }, 'Buffett Indicator', value => `${value.toFixed(2)}%`);
        }
    };

    const renderYieldCurve = async () => {
        const data = await fetchMarketData('yield_curve');
        if (data && data.observations) {
            const labels = data.observations.map(item => item.date);
            const values = data.observations.map(item => item.value);
            renderChart('yield-curve-chart', { labels, values }, '10Y-2Y Yield Curve', value => `${value.toFixed(2)}%`);
        }
    };

    const renderFedBalanceSheetChange = async () => {
        const fedAssetsData = await fetchMarketData('fed_balance_sheet');
        if (fedAssetsData && fedAssetsData.observations) {
            const fedAssetsObs = fedAssetsData.observations;
            const labels = [];
            const values = [];

            for (let i = 52; i < fedAssetsObs.length; i++) {
                const current = fedAssetsObs[i].value;
                const previous = fedAssetsObs[i - 52].value;
                const change = ((current - previous) / previous) * 100;

                labels.push(fedAssetsObs[i].date);
                values.push(change);
            }

            renderChart('fed-balance-sheet-chart', { labels, values }, 'Fed Balance Sheet YoY % Change', value => `${value.toFixed(2)}%`);
        }
    };

    const renderMarginDebtAcceleration = async () => {
        const marginDebtData = await fetchMarketData('margin_debt');
        if (marginDebtData && marginDebtData.observations) {
            const marginDebtObs = marginDebtData.observations;
            const from = marginDebtObs[0].date;
            const to = marginDebtObs[marginDebtObs.length - 1].date;
            const sp500Data = await fetchData(`/api/yahoo/historical?symbol=^GSPC&from=${from}&to=${to}`);

            if (sp500Data) {
                const accelerationValues = [];
                const labels = [];

                for (let i = 4; i < marginDebtObs.length; i++) {
                    const currentMarginDebt = marginDebtObs[i].value;
                    const prevMarginDebt = marginDebtObs[i - 4].value;
                    const marginDebtChange = ((currentMarginDebt - prevMarginDebt) / prevMarginDebt) * 100;

                    const currentDate = marginDebtObs[i].date;
                    const findClosestDate = (date, data) => Object.keys(data).reduce((prev, curr) => {
                        return (Math.abs(new Date(curr) - new Date(date)) < Math.abs(new Date(prev) - new Date(date)) ? curr : prev);
                    });

                    const closestCurrentSp500Date = findClosestDate(currentDate, sp500Data);
                    const closestPrevSp500Date = findClosestDate(marginDebtObs[i - 4].date, sp500Data);

                    const currentSp500 = sp500Data[closestCurrentSp500Date];
                    const prevSp500 = sp500Data[closestPrevSp500Date];

                    if (currentSp500 && prevSp500) {
                        const sp500Change = ((currentSp500 - prevSp500) / prevSp500) * 100;
                        const acceleration = marginDebtChange - sp500Change;

                        labels.push(currentDate);
                        accelerationValues.push(acceleration);
                    }
                }
                const smoothedValues = [];
                const lookback = 8; // quarters

                for (let i = lookback - 1; i < accelerationValues.length; i++) {
                    let sum = 0;
                    for (let j = 0; j < lookback; j++) {
                        sum += accelerationValues[i - j];
                    }
                    smoothedValues.push(sum / lookback);
                }
                const smoothedLabels = labels.slice(lookback - 1);

                renderChart(
                    'margin-debt-chart', 
                    // Pass the new smoothed data to the chart
                    { labels: smoothedLabels, values: smoothedValues }, 
                    'Margin Debt Acceleration (vs. S&P 500), 6-Month SMA', 
                    value => `${value.toFixed(2)}%`
                );
            }
        }
    };

    const renderADLine = async () => {
        const to = new Date().toISOString().split('T')[0];
        const from = '1977-01-01';

        const rspData = await getHistoricalDataAPI('RSP', from, to);
        const spyData = await getHistoricalDataAPI('SPY', from, to);

        if (rspData && spyData) {
            const ratioData = [];
            const allDates = new Set([...Object.keys(rspData), ...Object.keys(spyData)]);
            const sortedDates = Array.from(allDates).sort((a, b) => new Date(a) - new Date(b));

            sortedDates.forEach(date => {
                const rspPrice = rspData[date];
                const spyPrice = spyData[date];

                if (rspPrice && spyPrice) {
                    ratioData.push({ date: date, value: rspPrice / spyPrice });
                }
            });

            const labels = [];
            const values = [];
            const tradingDaysInYear = 252;

            if (ratioData.length > tradingDaysInYear) {
                for (let i = tradingDaysInYear; i < ratioData.length; i++) {
                    const currentRatio = ratioData[i].value;
                    const prevRatio = ratioData[i - tradingDaysInYear].value;
                    
                    if (prevRatio !== 0) {
                        const yoyChange = ((currentRatio - prevRatio) / prevRatio) * 100;
                        labels.push(ratioData[i].date);
                        values.push(yoyChange);
                    }
                }
            }

            const adLineLabelsPlugin = {
                id: 'adLineLabels',
                afterDraw: (chart) => {
                    const { ctx, chartArea: { top, bottom, right } } = chart;
                    ctx.save();
                    ctx.font = '12px Arial';
                    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
                    ctx.textAlign = 'right';

                    ctx.fillText('Market Outperforms', right - 10, top + 20);
                    ctx.fillText('Large Caps Outperform', right - 10, bottom - 10);

                    ctx.restore();
                }
            };

            renderChart('ad-line-chart', { labels, values }, 'Advance/Decline Line (RSP/SPY Ratio) YoY % Change', value => `${value.toFixed(2)}%`, [adLineLabelsPlugin]);
        }
    };

    const renderFedFundsRate = async () => {
        const data = await fetchMarketData('fed_funds_rate');
        if (data && data.observations) {
            const labels = data.observations.map(item => item.date);
            const values = data.observations.map(item => item.value);
            renderChart('fed-funds-rate-chart', { labels, values }, 'Federal Funds Effective Rate', value => `${value.toFixed(2)}%`);
        }
    };

    if(apiKeys && apiKeys.fred) {
        renderBuffettIndicator();
        renderYieldCurve();
        renderMarginDebtAcceleration();
        renderFedBalanceSheetChange();
        renderADLine();
        renderFedFundsRate();
    }
};