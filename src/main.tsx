import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { FeedbackOverlay } from './components/FeedbackOverlay';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <FeedbackOverlay />
  </>,
);
