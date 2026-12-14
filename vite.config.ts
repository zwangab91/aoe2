import { defineConfig } from 'vite';
import { multiplayer } from './server/dev-plugin';

export default defineConfig({
  base: './',
  plugins: [multiplayer()],
  server: { host: '0.0.0.0', port: 3000, strictPort: true },
  build: { target: 'es2022' },
});
