import {createRoot} from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { FeedbackOverlay } from './components/FeedbackOverlay';
import './index.css';

// A phone or wall screen kept showing an old cached version after a release (Director, 2026-12-18):
// the new version is now activated and the page reloaded as soon as it is found, and an open
// screen checks for a new version every 15 minutes and whenever it comes back to the foreground.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    const check = () => {
      if (navigator.onLine) void registration.update().catch(() => undefined);
    };
    setInterval(check, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  },
});

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <FeedbackOverlay />
  </>,
);
