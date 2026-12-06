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

// Acceso de depuración sólo en desarrollo
if (import.meta.env.DEV) Object.assign(window, { __app: app, __cloud: cloud });
