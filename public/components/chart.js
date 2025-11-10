import { formatCurrency } from './shared.js';

const _createGenericChart = (container, initialHistory, config) => {
    container.innerHTML = ''; // Clear the container

    const chartOptionsContainer = document.createElement('div');
    chartOptionsContainer.className = 'chart-options';
    chartOptionsContainer.innerHTML = `
        <button data-period="week">1W</button>
        <button data-period="month">1M</button>
        <button data-period="year">1Y</button>
        <button data-period="5y">5Y</button>
        <button data-period="ytd" class="active">YTD</button>
        <button data-period="all">All</button>
        <label class="compare-label">
            <input type="checkbox" class="compare-msci-checkbox">
            MSCI World
        </label>
    `;

    const chartCanvas = document.createElement('canvas');
    container.appendChild(chartOptionsContainer);
    container.appendChild(chartCanvas);

    const compareLabel = chartOptionsContainer.querySelector('.compare-label');
    if (!config.showMsciToggle) {
        compareLabel.style.display = 'none';
    }

    let portfolioChart;
    let chartPeriod = 'ytd';
    let compareMsci = false;
    let history = initialHistory;
    let msciRawData = config.msciData;

    const chartOptionsButtons = {};
    chartOptionsContainer.querySelectorAll('button[data-period]').forEach(btn => {
        chartOptionsButtons[btn.dataset.period] = btn;
    });
    const compareMsciCheckbox = chartOptionsContainer.querySelector('.compare-msci-checkbox');

    const updateChartOptionsUI = () => {
        for (const period in chartOptionsButtons) {
            chartOptionsButtons[period].classList.toggle('active', period === chartPeriod);
        }
        if (config.showMsciToggle) {
            compareMsciCheckbox.checked = compareMsci;
        }
    };

    const setChartPeriod = (period) => {
        chartPeriod = period;
        updateChartOptionsUI();
        renderChart();
    };

    const toggleCompareMsci = () => {
        compareMsci = !compareMsci;
        updateChartOptionsUI();
        renderChart();
    };

    for (const period in chartOptionsButtons) {
        chartOptionsButtons[period].addEventListener('click', () => setChartPeriod(period));
    }
    if (config.showMsciToggle) {
        compareMsciCheckbox.addEventListener('change', toggleCompareMsci);
    }

    const getFilteredHistory = (sourceHistory) => {
        const now = new Date();
        let startDate = new Date(0);

        if (chartPeriod !== 'all') {
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            switch (chartPeriod) {
                case 'week':
                    startDate = new Date(today.setDate(today.getDate() - 7));
                    break;
                case 'month':
                    startDate = new Date(today.setMonth(today.getMonth() - 1));
                    break;
                case 'year':
                    startDate = new Date(today.setFullYear(today.getFullYear() - 1));
                    break;
                case '5y':
                    startDate = new Date(today.setFullYear(today.getFullYear() - 5));
                    break;
                case 'ytd':
                    startDate = new Date(now.getFullYear(), 0, 1);
                    break;
            }
        }

        return sourceHistory.filter(h => new Date(h.date) >= startDate);
    };

    const renderChart = () => {
        if (portfolioChart) {
            portfolioChart.destroy();
        }

        const periodHistory = getFilteredHistory(history);

        if (!periodHistory.length) {
            return;
        }

        const chartData = config.dataProcessor(periodHistory);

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

        const datasets = [{
            label: config.mainLabel,
            data: chartData,
            borderWidth: 2,
            fill: true,
            tension: 0.4,
            pointRadius: 0,
        }];

        if (config.showMsciToggle && compareMsci && msciRawData && periodHistory.length > 0) {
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

            let firstValidIndex = 0;
            let msciPriceStart = null;

            while(firstValidIndex < periodHistory.length) {
                msciPriceStart = getPriceOnDate(new Date(periodHistory[firstValidIndex].date), msciRawData);
                if (msciPriceStart) break;
                firstValidIndex++;
            }

            if (msciPriceStart) {
                const portfolioStartValue = periodHistory[firstValidIndex].value;
                const msciChartData = periodHistory.map((h, index) => {
                    if (index < firstValidIndex) return null;

                    const msciPriceCurrent = getPriceOnDate(new Date(h.date), msciRawData);
                    if (msciPriceCurrent) {
                        const msciReturn = (msciPriceCurrent / msciPriceStart) - 1;
                        return portfolioStartValue * msciReturn;
                    }
                    return null;
                });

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

        const ctx = chartCanvas.getContext('2d');
        
        const data = { 
            labels: periodHistory.map(h => h.date),
            datasets: datasets
        };

        const chartOptions = {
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

                            switch (chartPeriod) {
                                case 'all':
                                case '5y':
                                    if (index > 0) {
                                        const prevLabel = this.getLabelForValue(ticks[index - 1].value);
                                        if (new Date(prevLabel).getFullYear() !== date.getFullYear()) {
                                            return date.getFullYear();
                                        }
                                    } else {
                                        return date.getFullYear();
                                    }
                                    return null;
                                case 'year':
                                case 'ytd':
                                    if (index > 0) {
                                        const prevLabel = this.getLabelForValue(ticks[index - 1].value);
                                        if (new Date(prevLabel).getMonth() !== date.getMonth()) {
                                            return date.toLocaleString('default', { month: 'short' });
                                        }
                                    } else {
                                        return date.toLocaleString('default', { month: 'short' });
                                    }
                                    return null;
                                case 'month':
                                    return date.getDate();
                                case 'week':
                                    return date.toLocaleString('default', { weekday: 'short' });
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
                    position: 'cursor',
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
                borderColor: ctx => config.segmentColors.borderColor(ctx),
                backgroundColor: ctx => config.segmentColors.backgroundColor(ctx)
            }
        };

        portfolioChart = new Chart(ctx, {
            type: 'line',
            data: data,
            options: chartOptions,
            plugins: [crosshairPlugin]
        });
    };

    const updateData = (newHistory, newMsciRawData) => {
        history = newHistory;
        if (config.showMsciToggle) {
            msciRawData = newMsciRawData;
        }
        renderChart();
    };

    const destroy = () => {
        if (portfolioChart) {
            portfolioChart.destroy();
        }
    };

    renderChart();

    return { updateData, destroy };
};

export const createPortfolioChart = (container, history, msciRawData) => {
    const rootStyles = getComputedStyle(document.documentElement);
    const green = rootStyles.getPropertyValue('--green-color').trim();
    const red = rootStyles.getPropertyValue('--red-color').trim();

    const config = {
        showMsciToggle: true,
        msciData: msciRawData,
        mainLabel: 'Portfolio Return',
        dataProcessor: (periodHistory) => {
            if (!periodHistory.length || !periodHistory[0].hasOwnProperty('cost')) return [];
            const firstGain = periodHistory[0].value - periodHistory[0].cost;
            return periodHistory.map(h => (h.value - h.cost) - firstGain);
        },
        segmentColors: {
            borderColor: (ctx) => {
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
            backgroundColor: (ctx) => {
                if (ctx.datasetIndex === 0) {
                    const y0 = ctx.p0.parsed.y;
                    const bg_green = 'rgba(50, 205, 50, 0.05)';
                    const bg_red = 'rgba(220, 20, 60, 0.05)';
                    return y0 >= 0 ? bg_green : bg_red;
                }
                return undefined;
            }
        }
    };
    return _createGenericChart(container, history, config);
};

export const createPriceChart = (container, history) => {
    const rootStyles = getComputedStyle(document.documentElement);
    const green = rootStyles.getPropertyValue('--green-color').trim();

    const config = {
        showMsciToggle: false,
        msciData: null,
        mainLabel: 'Price',
        dataProcessor: (periodHistory) => {
            if (!periodHistory.length) return [];
            return periodHistory.map(h => h.value);
        },
        segmentColors: {
            borderColor: () => green,
            backgroundColor: () => 'rgba(50, 205, 50, 0.05)'
        }
    };
    return _createGenericChart(container, history, config);
};
