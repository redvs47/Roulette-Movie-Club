import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { applyTheme, savedTheme } from './lib/theme';
import { easyFontOn, setEasyFont } from './lib/prefs';
import { startTranslation } from './lib/i18n';

applyTheme(savedTheme());
setEasyFont(easyFontOn());
startTranslation();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
