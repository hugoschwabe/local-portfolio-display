import { formatCurrency } from './shared.js';

export const renderHeader = (onLock, onRefresh) => {
    const totalValueEl = document.getElementById('total-value');
    const currentPerformanceEl = document.getElementById('current-performance');
    const lockAppButton = document.getElementById('lock-app-button');
    const refreshPricesButton = document.getElementById('refresh-prices-button');

    const calculateTotalValue = (assets) => {
        return assets.reduce((total, asset) => {
            return total + (asset.currentPrice || asset.purchasePrice) * asset.quantity;
        }, 0);
    };

    const calculateTotalCost = (assets) => {
        return assets.reduce((total, asset) => {
            return total + asset.purchasePrice * asset.quantity;
        }, 0);
    };

    const updateHeader = (assets) => {
        const totalValue = calculateTotalValue(assets);
        const totalCost = calculateTotalCost(assets);
        const totalGainLoss = totalValue - totalCost;
        const totalGainLossPercent = totalCost > 0 ? (totalGainLoss / totalCost) * 100 : 0;

        totalValueEl.textContent = formatCurrency(totalValue);
        currentPerformanceEl.innerHTML = `
            <span class="position-gain ${totalGainLoss >= 0 ? 'positive' : 'negative'}" style="font-size: 1rem; font-weight: 500;">
                ${formatCurrency(totalGainLoss)} (${totalGainLossPercent.toFixed(2)}%)
            </span>
        `;
    };

    lockAppButton.addEventListener('click', onLock);
    refreshPricesButton.addEventListener('click', onRefresh);

    return { updateHeader };
};