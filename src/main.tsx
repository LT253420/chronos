import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

/**
 * Punto de entrada de Chronos.
 *
 * Monta el componente raíz <App /> dentro del div #root del index.html.
 * StrictMode ayuda a detectar efectos secundarios no deseados durante el
 * desarrollo, sin afectar al comportamiento en producción.
 */
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
