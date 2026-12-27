import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {isNativeCapacitorApp} from './config/api';
import {initCapacitorNative} from './utils/capacitorNative';
import './index.css';

initCapacitorNative();

if (!isNativeCapacitorApp()) {
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(<App />);
