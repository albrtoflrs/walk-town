import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// WebXR y la cámara exigen HTTPS: en desarrollo usamos un certificado local
// para poder abrir el juego desde el teléfono en la misma red Wi-Fi.
export default defineConfig(({ command }) => ({
  base: './',
  plugins: command === 'serve' && process.env.NO_SSL !== '1' ? [basicSsl()] : [],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
  },
}));
