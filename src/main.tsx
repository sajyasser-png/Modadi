import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        setInterval(() => {
          void registration.update().catch(() => undefined);
        }, 60 * 1000);
      }
    },
    onNeedRefresh() {
      if (typeof caches !== 'undefined') {
        void caches
          .keys()
          .then((names) => Promise.all(names.map((n) => caches.delete(n))))
          .finally(() => window.location.reload());
      } else {
        window.location.reload();
      }
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);

