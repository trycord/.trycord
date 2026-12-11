import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './app/App';
import { applyDensity, storedDensity } from './platform/appearance';
import './styles/tokens.css';
import './styles/base.css';

// The reader's density is on the root before the first paint of the app.
applyDensity(storedDensity());

const mount = document.getElementById('root');
if (!mount) throw new Error('The root element is missing from index.html.');

createRoot(mount).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
