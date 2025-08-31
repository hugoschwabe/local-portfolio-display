import { formatCurrency, getHistoricalDataAPI, convertToEUR } from './shared.js';

export const renderHome = (transactions, exchangeRates, cache) => {
	const positionsList = document.getElementById('positions-list');
	const chartCanvas = document.getElementById('portfolio-chart');
		const yearlyPerformanceContainer = document.getElementById('yearly-performance');
	let portfolioChart;
	let chartPeriod = 'all'; // 'day', 'week', 'month', 'year', 'all'
	let compareMsci = false;

	const chartOptionsButtons = {
		day: document.getElementById('chart-day'),
		week: document.getElementById('chart-week'),
		month: document.getElementById('chart-month'),
		year: document.getElementById('chart-year'),
		all: document.getElementById('chart-all'),
	};
	const compareMsciCheckbox = document.getElementById('compare-msci');

	const updateChartOptionsUI = () => {
		for (const period in chartOptionsButtons) {
			chartOptionsButtons[period].classList.toggle('active', period === chartPeriod);
		}
		compareMsciCheckbox.checked = compareMsci;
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
	chartOptionsButtons.all.addEventListener('click', () => setChartPeriod('all'));
	compareMsciCheckbox.addEventListener('change', toggleCompareMsci);
""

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
		if (cache.portfolioHistory) {
			return cache.portfolioHistory;
		}
		const assets = calculatePositions(currentTransactions);
		if (assets.length === 0) {
			return [];
		}

		const today = new Date().toISOString().split('T')[0];
		const earliestPurchaseDate = currentTransactions.reduce((earliest, t) => {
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
		
		currentTransactions.forEach(t => allDates.add(t.date));

		const sortedDates = Array.from(allDates).sort((a, b) => new Date(a) - new Date(b));

		const newHistory = [];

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

	const renderYearlyPerformance = (history, currentTransactions) => {
		const yearlyPerformanceContainer = document.getElementById('yearly-performance');
		yearlyPerformanceContainer.innerHTML = '';

		if (history.length === 0) {
			yearlyPerformanceContainer.innerHTML = '<p style="text-align: center; opacity: 0.7;">No historical data to analyze.</p>';
			return;
		}

		const calculateYearlyReturn = (year, externalCashFlows, history) => {
			const getMarketValueOnDate = (date, history) => {
				const dateStr = date.toISOString().split('T')[0];
				let bestPoint = null;
				for (let i = history.length - 1; i >= 0; i--) {
					if (history[i].date <= dateStr) {
						bestPoint = history[i];
						break;
					}
				}
				return bestPoint ? bestPoint.value : 0;
			};

			const startDate = new Date(year, 0, 1);
			const endDate = new Date(year, 11, 31);
			const totalDays = (endDate - startDate) / (1000 * 60 * 60 * 24) + 1;

			const startValue = getMarketValueOnDate(new Date(year, 0, 0), history);
			const endValue = getMarketValueOnDate(endDate, history);

			let netCashFlow = 0;
			let weightedCashFlowSum = 0;

			for (const flow of externalCashFlows) {
				netCashFlow += flow.amount;

				const flowDate = new Date(flow.date);
				const daysIn = (flowDate - startDate) / (1000 * 60 * 60 * 24);
				
				const weight = (totalDays - daysIn) / totalDays;
				weightedCashFlowSum += flow.amount * weight;
			}

			const gainLoss = endValue - startValue - netCashFlow;
			const averageCapital = startValue + weightedCashFlowSum;

			if (averageCapital === 0) return { roi: '0.00%', gainLoss, averageCapital };

			const roi = (gainLoss / averageCapital) * 100;
			return { roi: roi.toFixed(2) + '%', gainLoss, averageCapital };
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
			<div style="text-align: right;">ROI</div>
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

			const { roi, gainLoss, averageCapital } = calculateYearlyReturn(year, externalCashFlows, history);
			
			const performanceEl = document.createElement('div');
			performanceEl.className = 'yearly-performance-item';
			performanceEl.innerHTML = `
				<div style="text-align: left;">${year}</div>
				<div style="text-align: right;">${formatCurrency(averageCapital)}</div>
				<div class="position-gain ${gainLoss >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
					${formatCurrency(gainLoss)}
				</div>
				<div class="position-gain ${gainLoss >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
					${roi}
				</div>
			`;
			yearlyPerformanceContainer.appendChild(performanceEl);
		}

		// --- Total Performance (Simple Gain/Loss on Total Cost) ---
		const { totalValue, totalCost } = cache;
		const totalGainLoss = totalValue - totalCost;
		let totalGainLossPercent = totalCost > 0 ? (totalGainLoss / totalCost) * 100 : 0;

		const totalEl = document.createElement('div');
		totalEl.className = 'yearly-performance-item';
		totalEl.style.fontWeight = 'bold';
		totalEl.innerHTML = `
			<div style="text-align: left;">Total</div>
			<div></div>
			<div class="position-gain ${totalGainLoss >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
				${formatCurrency(totalGainLoss)}
			</div>
			<div class="position-gain ${totalGainLoss >= 0 ? 'positive' : 'negative'}" style="text-align: right;">
				${totalGainLossPercent.toFixed(2)}%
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
			}
		}

		return cache.portfolioHistory.filter(h => new Date(h.date) >= startDate);
	};

	const renderChart = async (history, animation = true) => {
		const portfolioHistory = getFilteredHistory();

		const labels = [];
		const chartData = [];
		if (portfolioHistory.length > 0) {
			// The first point is always 0% change for the selected period
			labels.push(portfolioHistory[0].date);
			chartData.push(0);

			// Use a running cumulative return (Time-Weighted Rate of Return)
			let cumulativeReturn = 1.0;

			for (let i = 1; i < portfolioHistory.length; i++) {
				const prevPoint = portfolioHistory[i - 1];
				const currentPoint = portfolioHistory[i];

				const prevValue = prevPoint.value;
				const cashFlow = currentPoint.cost - prevPoint.cost;

				let dailyReturn = 0;
				// Calculate return for the sub-period, avoiding division by zero
				if (prevValue > 0) {
					dailyReturn = (currentPoint.value - prevValue - cashFlow) / prevValue;
				}
				
				// Geometrically link the daily returns
				cumulativeReturn *= (1 + dailyReturn);
				
				labels.push(currentPoint.date);
				// Store the cumulative return in the chart data
				chartData.push((cumulativeReturn - 1) * 100);
			}
		}

		const datasets = [{
			label: 'Portfolio Change %',
			data: chartData,
			borderColor: '#3b82f6',
			borderWidth: 2,
			fill: true,
			tension: 0.4,
			pointRadius: 0,
		}];

		if (compareMsci) {
			const msciHistory = await getMsciData(portfolioHistory[0]?.date);
			const msciData = msciHistory.map(h => h.value);
			datasets.push({
				label: 'MSCI World',
				data: msciData,
				borderColor: '#e0e0e0',
				borderWidth: 2,
				fill: false,
				tension: 0.4,
				pointRadius: 0,
				borderDash: [5, 5],
			});
		}

		const ctx = chartCanvas.getContext('2d');
		const data = { labels, datasets };

		const chartOptions = {
			responsive: true,
			maintainAspectRatio: false,
			animation: animation,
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
				legend: { 
					display: true,
					labels: {
						color: 'white'
					}
				},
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

	const getMsciData = async (startDate) => {
		if (cache.msciHistory) {
			return cache.msciHistory;
		}

		const today = new Date().toISOString().split('T')[0];
		const msciRawData = await getHistoricalDataAPI('URTH', startDate, today);

		if (!msciRawData) {
			return [];
		}

		const msciHistory = [];
		let startValue = 0;

		for (const date in msciRawData) {
			if (startValue === 0) {
				startValue = msciRawData[date];
			}
			const currentValue = msciRawData[date];
			const percentageChange = ((currentValue - startValue) / startValue) * 100;
			msciHistory.push({ date: date, value: percentageChange });
		}

		cache.msciHistory = msciHistory;
		return msciHistory;
	};

	const updateView = async (assets, currentTransactions) => {
		renderPositions(assets);
		const history = await rebuildPortfolioHistory(currentTransactions);
		cache.portfolioHistory = history; // Cache the result
		renderChart(history, false);
		renderYearlyPerformance(history, currentTransactions);
		updateChartOptionsUI();
	};

	return { updateView };
};