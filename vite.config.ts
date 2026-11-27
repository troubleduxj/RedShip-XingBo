import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    host: true,
    // 后端只接受白名单里的 Origin（backend/redship_engine/data/serve.yaml 的
    // server.allowed_origins）。Vite 默认会在 5173 被占用时自动换到 5174，
    // 那样页面能打开但 WS 握手被 403 拒绝，表现成「等待演播信号」——
    // 与其静默漂移，不如直接报端口占用。
    strictPort: true,
  },
});
