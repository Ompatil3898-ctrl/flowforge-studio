import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

async function mountApi(server) {
  const { default: run } = await import('./api/run.js')
  server.middlewares.use('/api/run', run)
}

export default defineConfig({
  // Keep the graph library cacheable when only app rules or screens change.
  build: { rollupOptions: { output: { manualChunks: { canvas: ['@xyflow/react'] } } } },
  plugins: [
    react(),
    tailwind(),
    {
      name: 'flowforge-api',
      configureServer: mountApi,
      configurePreviewServer: mountApi,
    },
  ],
})
