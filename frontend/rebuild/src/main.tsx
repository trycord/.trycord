import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './app/App';
import './styles/tokens.css';
import './styles/base.css';

const mount = document.getElementById('root');
if (!mount) throw new Error('The root element is missing from index.html.');

createRoot(mount).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
