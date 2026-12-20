import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './app/App';
import { FeedbackViewport } from './components/feedback/FeedbackViewport';
import { startPwa } from './lib/pwa';
import './styles.css';
import './pwa.css';
import './academic.css';

startPwa();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <FeedbackViewport />
  </React.StrictMode>,
);
