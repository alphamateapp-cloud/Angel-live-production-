import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {initCapacitorNative} from './utils/capacitorNative';
import {registerPwaUpdateBridge} from './utils/pwaUpdateBridge';
import './index.css';

initCapacitorNative();
registerPwaUpdateBridge();

createRoot(document.getElementById('root')!).render(<App />);
