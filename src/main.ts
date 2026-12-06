import '@fontsource/im-fell-english-sc/400.css';
import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/500.css';
import '@fontsource/eb-garamond/600.css';
import '@fontsource/eb-garamond/400-italic.css';
import './ui/styles.css';
import { App } from './App';
import { cloud } from './net/cloud';

const app = new App();
app.start().catch((e) => {
  console.error(e);
  const ui = document.getElementById('ui')!;
  ui.innerHTML = `<div style="position:fixed;inset:0;display:grid;place-items:center;color:#f3dcb0;font-family:Georgia;padding:24px;text-align:center">Algo se rompió al cargar el burgo.<br><small>${String(e)}</small></div>`;
});

// Si algo falla en el teléfono, que se vea (y se pueda contar) en vez de quedarse sin respuesta
let shown = 0;
function report(msg: string) {
  if (/ResizeObserver|^Script error/.test(msg) || shown++ > 3) return;
  const box = document.createElement('div');
  box.className = 'err-box parchment';
  box.innerHTML = `<b>Algo falló</b><small></small><span>Toca para cerrar</span>`;
  box.querySelector('small')!.textContent = msg.slice(0, 240);
  box.addEventListener('click', () => box.remove());
  document.body.append(box);
  setTimeout(() => box.remove(), 15000);
}
window.addEventListener('error', (e) => report(String(e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => report(String((e.reason && (e.reason.message || e.reason)) || 'error')));

// Acceso de depuración sólo en desarrollo
if (import.meta.env.DEV) Object.assign(window, { __app: app, __cloud: cloud });
