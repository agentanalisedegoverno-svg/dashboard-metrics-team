import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    proxy: {
      '/api/pncp/comprasgov': { target: 'https://dadosabertos.compras.gov.br', changeOrigin: true, rewrite: path => path.replace(/^\/api\/pncp\/comprasgov/, '') },
      '/api/pncp': { target: 'https://pncp.gov.br/api', changeOrigin: true, rewrite: path => path.replace(/^\/api\/pncp/, '') },
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true },
    },
  },
  // Keep the Pages build isolated from machine-level PostCSS configuration.
  css: { postcss: { plugins: [] } },
  build: { target: 'es2022' },
  test: { environment: 'node', testTimeout: 20_000, include: ['src/**/*.test.ts', 'functions/**/*.test.ts', 'db/**/*.test.ts', 'homolog/**/*.test.ts', 'servidor/**/*.test.ts', 'mcp/**/*.test.mjs'],
    coverage: { provider: 'v8', include: ['src/domain/**', 'functions/**'], exclude: ['**/*.test.ts', '**/*.perf.ts'], reporter: ['text', 'lcov'] } },
})
