import { formatCurrency } from './shared.js';

export const renderHeader = (transactions, onLock, refreshData) => {
    const totalValueEl = document.getElementById('total-value');
    const currentPerformanceEl = document.getElementById('current-performance');
    const refreshButton = document.getElementById('refresh-prices-button');

    refreshButton.addEventListener('click', refreshData);

    const updateHeader = (cache) => {
        const { totalValue, totalCost } = cache;
        const totalGainLoss = totalValue - totalCost;
        const totalGainLossPercent = totalCost > 0 ? (totalGainLoss / totalCost) * 100 : 0;

        totalValueEl.textContent = formatCurrency(totalValue);
        currentPerformanceEl.innerHTML = `
            <span class="position-gain ${totalGainLoss >= 0 ? 'positive' : 'negative'}" style="font-size: 1rem; font-weight: 500;">
                ${formatCurrency(totalGainLoss)} (${totalGainLossPercent.toFixed(2)}%)
            </span>
        `;
    };

    return { updateHeader };
};