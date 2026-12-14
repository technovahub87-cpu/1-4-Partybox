import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initNativeCapacitorBridge} from './services/nativeBridge';

initNativeCapacitorBridge();

createRoot(document.getElementById('root')!).render(<App />);
