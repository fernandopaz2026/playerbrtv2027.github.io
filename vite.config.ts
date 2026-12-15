import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Servidor local apenas: o app roda em http://localhost e não precisa de
// nenhuma hospedagem externa. O proxy opcional (server/proxy.mjs) roda numa
// porta separada, só quando o usuário escolhe ativá-lo.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5188,
    strictPort: false,
    open: false,
  },
  preview: {
    port: 5188,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
  },
})
