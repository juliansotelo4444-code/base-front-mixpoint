import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.jsx';
import './styles/global.css';

if ('serviceWorker' in navigator) {
    registerSW({
        immediate: true,
        onNeedRefresh() {
            window.dispatchEvent(new CustomEvent('mixpoint-pwa-update'));
        },
        onRegisteredSW(_swUrl, registration) {
            if (!registration) return;
            setInterval(() => {
                if (navigator.onLine) {
                    registration.update().catch(() => {});
                }
            }, 30 * 60 * 1000);
        }
    });
}

createRoot(document.getElementById('root')).render(
    <StrictMode>
        <App />
    </StrictMode>
);
