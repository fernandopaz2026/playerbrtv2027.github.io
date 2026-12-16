import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Servidor local apenas: o app roda em http://localhost e não precisa de
// nenhuma hospedagem externa. O proxy opcional (server/proxy.mjs) roda numa
// porta separada, só quando o usuário escolhe ativá-lo.
// base './' = caminhos RELATIVOS: o mesmo build funciona em http://localhost, em qualquer subpasta
// (GitHub Pages de projeto: usuario.github.io/repositorio/) e até abrindo de uma pasta estática.
// Com o padrão ('/'), o GitHub Pages procura /assets/... na raiz do domínio e dá 404 => tela preta.
export default defineConfig({
  base: './',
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
