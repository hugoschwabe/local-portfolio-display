import { getSalt, deriveKey, loadData } from './shared.js';

export const renderLogin = (onLogin) => {
    const app = document.getElementById('app');
    const lockScreen = document.getElementById('lock-screen');
    const passwordForm = document.getElementById('password-form');
    const passwordInput = document.getElementById('password-input');
    const passwordButton = document.getElementById('password-button');
    const lockTitle = document.getElementById('lock-title');
    const lockSubtitle = document.getElementById('lock-subtitle');
    const errorMessage = document.getElementById('error-message');

    const init = async () => {
        const response = await fetch('/api/transactions');
        const data = await response.json();

        if (data) {
            lockTitle.textContent = 'Unlock Portfolio';
            lockSubtitle.textContent = 'Enter your password to decrypt your data.';
            passwordButton.textContent = 'Unlock';
        } else {
            lockTitle.textContent = 'Set Your Password';
            lockSubtitle.textContent = 'This password encrypts your data locally.';
            passwordButton.textContent = 'Set & Unlock';
        }
    };

    passwordForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const password = passwordInput.value;
        const salt = getSalt();
        errorMessage.textContent = '';
        passwordInput.value = '';
        
        try {
            const encryptionKey = await deriveKey(password, salt);
            const data = await loadData(encryptionKey);
            onLogin(encryptionKey, data.transactions);
        } catch (err) {
            errorMessage.textContent = err.message;
            console.error(err);
        }
    });

    init();
};