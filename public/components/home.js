import { formatCurrency, getHistoricalDataAPI, convertToEUR, getAssetDetailsAPI } from './shared.js';
import { createPortfolioChart, createPriceChart } from './chart.js';

export const renderHome = (transactions, exchangeRates) => {
    const positionsList = document.getElementById('positions-list');
    const chartContainer = document.getElementById('chart-container');
    const yearlyPerformanceContainer = document.getElementById('yearly-performance');
    let portfolioChart;

    const showPositionPopup = async (asset) => {
        document.body.style.overflow = 'hidden';
        const popupOverlay = document.createElement('div');
        popupOverlay.className = 'popup-overlay';
        popupOverlay.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); display: flex; justify-content: center; align-items: center; z-index: 1000;';
        document.body.appendChild(popupOverlay);

        const popup = document.createElement('div');
        popup.className = 'popup';
        popup.style.cssText = 'background: #2a2a2a; color: #fff; border-radius: 8px; padding: 20px; width: 80%; max-width: 900px; box-shadow: 0 5px 15px rgba(0,0,0,0.3); max-height: 90vh; overflow-y: auto;';
        popupOverlay.appendChild(popup);

        const closePopup = () => {
            document.body.style.overflow = '';
            document.body.removeChild(popupOverlay);
        };

        popupOverlay.addEventListener('click', (e) => {
            if (e.target === popupOverlay) {
                closePopup();
            }
        });

        popup.innerHTML = '<div style="color: white; font-size: 20px; text-align: center; padding: 40px;">Loading asset details...</div>';

        try {
            const assetDetails = await getAssetDetailsAPI(asset.symbol);

            if (!assetDetails) {
                popup.innerHTML = '<div style="color: white; font-size: 20px; text-align: center; padding: 40px;">Could not load asset details.</div>';
                const closeButton = document.createElement('button');
                closeButton.className = 'close-button';
                closeButton.style.cssText = 'background: none; border: none; color: #fff; font-size: 24px; cursor: pointer; position: absolute; top: 10px; right: 15px;';
                closeButton.innerHTML = '&times;';
                closeButton.addEventListener('click', closePopup);
                popup.appendChild(closeButton);
                return;
            }

            const popupHeader = document.createElement('div');
            popupHeader.className = 'popup-header';
            popupHeader.style.cssText = 'display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #444; padding-bottom: 10px; margin-bottom: 20px;';
            popupHeader.innerHTML = `
                <h2 style="margin: 0; font-size: 1.5em; line-height: 1.2;">${assetDetails.longName || asset.name} (${asset.symbol})</h2>
                <button class="close-button" style="background: none; border: none; color: #fff; font-size: 30px; cursor: pointer; padding: 0 10px;">&times;</button>
            `;

            const popupContent = document.createElement('div');
            popupContent.className = 'popup-content';
            
            const formatValue = (value, formatter) => {
                if (value === null || typeof value === 'undefined' || (typeof value === 'object' && !Object.keys(value).length)) return 'N/A';
                if (formatter) return formatter(value);
                if (typeof value === 'object') return value.fmt || value.raw || 'N/A';
                return value;
            };
            const formatPercent = (val) => `${(val * 100).toFixed(2)}%`;

            const summarySection = document.createElement('div');
            summarySection.className = 'popup-summary';
            summarySection.innerHTML = `
                <p style="font-size: 0.9em; opacity: 0.9; max-height: 100px; overflow-y: auto; padding-right: 10px; margin-bottom: 20px;">${assetDetails.summaryProfile?.longBusinessSummary || 'No summary available.'}</p>
                
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 20px; font-size: 0.85em;">
                    <div>
                        <h3 style="border-bottom: 1px solid #555; padding-bottom: 5px; margin-bottom: 10px; font-weight: 500;">Price Data</h3>
                        <div style="display: grid; grid-template-columns: 2fr 3fr; gap: 8px;">
                            <div><strong>Price:</strong></div><div style="text-align: right;">${formatValue(assetDetails.currentPrice, formatCurrency)}</div>
                            <div><strong>Day Range:</strong></div><div style="text-align: right;">${formatValue(assetDetails.dayLow, formatCurrency)} - ${formatValue(assetDetails.dayHigh, formatCurrency)}</div>
                            <div><strong>52-Week Range:</strong></div><div style="text-align: right;">${formatValue(assetDetails.fiftyTwoWeekLow, formatCurrency)} - ${formatValue(assetDetails.fiftyTwoWeekHigh, formatCurrency)}</div>
                            <div><strong>Market Cap:</strong></div><div style="text-align: right;">${formatValue(assetDetails.marketCap, formatCurrency)}</div>
                            <div><strong>Volume:</strong></div><div style="text-align: right;">${formatValue(assetDetails.volume)}</div>
                            <div><strong>50d Avg Price:</strong></div><div style="text-align: right;">${formatValue(assetDetails.fiftyDayAverage, formatCurrency)}</div>
                            <div><strong>200d Avg Price:</strong></div><div style="text-align: right;">${formatValue(assetDetails.twoHundredDayAverage, formatCurrency)}</div>
                        </div>
                    </div>
                    <div>
                        <h3 style="border-bottom: 1px solid #555; padding-bottom: 5px; margin-bottom: 10px; font-weight: 500;">Financials & Ratios</h3>
                        <div style="display: grid; grid-template-columns: 2fr 3fr; gap: 8px;">
                            <div><strong>P/E Ratio:</strong></div><div style="text-align: right;">${formatValue(assetDetails.trailingPE, v => v.toFixed(2))}</div>
                            <div><strong>EPS:</strong></div><div style="text-align: right;">${formatValue(assetDetails.trailingEps, v => v.toFixed(2))}</div>
                            <div><strong>Earnings Growth (yoy):</strong></div><div style="text-align: right;">${formatValue(assetDetails.earningsGrowth, formatPercent)}</div>
                            <div><strong>Revenue Growth (yoy):</strong></div><div style="text-align: right;">${formatValue(assetDetails.revenueGrowth, formatPercent)}</div>
                            <div><strong>Profit Margin:</strong></div><div style="text-align: right;">${formatValue(assetDetails.profitMargins, formatPercent)}</div>
                            <div><strong>Total Revenue:</strong></div><div style="text-align: right;">${formatValue(assetDetails.totalRevenue, formatCurrency)}</div>
                            <div><strong>Total Debt:</strong></div><div style="text-align: right;">${formatValue(assetDetails.totalDebt, formatCurrency)}</div>
                            <div><strong>Debt to Equity:</strong></div><div style="text-align: right;">${formatValue(assetDetails.debtToEquity, v => v.toFixed(2))}</div>
                            <div><strong>Return on Equity:</strong></div><div style="text-align: right;">${formatValue(assetDetails.returnOnEquity, formatPercent)}</div>
                        </div>
                    </div>
                </div>
            `;
            
            const chartSection = document.createElement('div');
            chartSection.className = 'popup-chart-container';
            chartSection.style.cssText = 'margin-top: 20px; min-height: 300px;';
            popupContent.appendChild(chartSection);

            popupContent.appendChild(summarySection);

            popup.innerHTML = '';
            popup.appendChild(popupHeader);
            popup.appendChild(popupContent);

            popup.querySelector('.close-button').addEventListener('click', closePopup);

            const today = new Date();
            const from = new Date();
            from.setFullYear(today.getFullYear() - 20);
            const historicalData = await getHistoricalDataAPI(asset.symbol, from.toISOString().split('T')[0], today.toISOString().split('T')[0]);

            if (historicalData && Object.keys(historicalData).length > 0) {
                const chartData = Object.entries(historicalData).map(([date, value]) => ({ date, value }));
                chartData.sort((a, b) => new Date(a.date) - new Date(b.date));
                createPriceChart(chartSection, chartData);
            } else {
                chartSection.innerHTML = '<p style="text-align: center; opacity: 0.7;">Could not load chart data.</p>';
            }
        } catch (error) {
            console.error('Failed to show position popup:', error);
            popup.innerHTML = '<div style="color: white; font-size: 20px; text-align: center; padding: 40px;">An error occurred while loading asset details.</div>';
            const closeButton = document.createElement('button');
            closeButton.className = 'close-button';
            closeButton.style.cssText = 'background: none; border: none; color: #fff; font-size: 24px; cursor: pointer; position: absolute; top: 10px; right: 15px;';
            closeButton.innerHTML = '&times;';
            closeButton.addEventListener('click', closePopup);
            popup.appendChild(closeButton);
        }
    };

    const renderPositions = (assets) => {
        positionsList.innerHTML = ''; // Clear previous content

        if (!assets || assets.length === 0) {
            positionsList.innerHTML = '<p style="text-align: center; opacity: 0.7;">No positions found.</p>';
            return;
        }

        const header = document.createElement('div');
        header.className = 'yearly-performance-header'; // Changed class
        header.innerHTML = `
            <div style="text-align: left;">Asset</div>
            <div style="text-align: right;">Quantity</div>
            <div style="text-align: right;">Price</div>
            <div style="text-align: right;">Value</div>
            <div style="text-align: right;">Gain/Loss</div>
        `;
        positionsList.appendChild(header);

        assets.forEach(asset => {
            const value = asset.currentPrice ? asset.currentPrice * asset.quantity : null;
            const gainLoss = value ? value - (asset.purchasePrice * asset.quantity) : null;

            const positionEl = document.createElement('div');
            positionEl.className = 'yearly-performance-item'; // Changed class
            positionEl.style.cursor = 'pointer';
            positionEl.innerHTML = `
                <div style="text-align: left;">${asset.name} (${asset.symbol})</div>
                <div style="text-align: right;">${asset.quantity.toFixed(2)}</div>
                <div style="text-align: right;">${asset.currentPrice ? formatCurrency(asset.currentPrice) : 'N/A'}</div>
                <div style="text-align: right;">${value ? formatCurrency(value) : 'N/A'}</div>
                <div class="position-gain ${gainLoss === null ? '' : (gainLoss >= 0 ? 'positive' : 'negative')}" style="text-align: right;">
                    ${gainLoss ? formatCurrency(gainLoss) : 'N/A'}
                </div>
            `;
            positionEl.addEventListener('click', () => showPositionPopup(asset));
            positionsList.appendChild(positionEl);
        });
    };



    const renderYearlyPerformance = (history, currentTransactions, msciRawData) => {
        const yearlyPerformanceContainer = document.getElementById('yearly-performance');
        yearlyPerformanceContainer.innerHTML = '';

        if (!history || history.length === 0) {
            yearlyPerformanceContainer.innerHTML = '<p style="text-align: center; opacity: 0.7;">No historical data to analyze.</p>';
            return;
        }

        const getPriceOnDate = (date, priceHistory) => {
            const dateStr = date.toISOString().split('T')[0];
            if (priceHistory && priceHistory[dateStr]) {
                return priceHistory[dateStr];
            }
            let closestPrice = null;
            if (priceHistory) {
                const sortedDates = Object.keys(priceHistory).sort();
                for (const d of sortedDates) {
                    if (d <= dateStr) {
                        closestPrice = priceHistory[d];
                    } else {
                        break;
                    }
                }
            }
            return closestPrice;
        };

        const calculateYearlyReturn = (year, externalCashFlows, history, msciRawData) => {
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

            const msciPriceStart = getPriceOnDate(new Date(year, 0, 1), msciRawData);
            const msciPriceEnd = getPriceOnDate(new Date(year, 11, 31), msciRawData);
            let msciGain = 0;
            if (msciPriceStart && msciPriceEnd && startPoint.value > 0) {
                const msciReturn = (msciPriceEnd / msciPriceStart) - 1;
                msciGain = startPoint.value * msciReturn;
            }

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
            const totalDays = (new Date(year, 11, 31) - startDate) / (1000 * 60 * 60 * 24) + 1;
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

            const { roi, gainLoss, msciGain, averageCapital } = calculateYearlyReturn(year, externalCashFlows, history, msciRawData);
            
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

    };



    const updateView = (assets, portfolioHistory, msciRawData, currentTransactions) => {
        renderPositions(assets);

        if (portfolioChart) {
            portfolioChart.destroy();
        }
        portfolioChart = createPortfolioChart(chartContainer, portfolioHistory, msciRawData);
        renderYearlyPerformance(portfolioHistory, currentTransactions, msciRawData);
    };

    return { updateView };
};