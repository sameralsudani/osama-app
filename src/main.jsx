import React from 'react';
import { createRoot } from 'react-dom/client';
import LoginGate from './components/LoginGate.jsx';
import './index.css';

const rootElement = document.getElementById('root');
const root = createRoot(rootElement);

root.render(
  <React.StrictMode>
    <LoginGate />
  </React.StrictMode>
);
