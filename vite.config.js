import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/piped': {
        target: 'https://api.piped.private.coffee',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/piped/, ''),
      },
      '/api/saavn': {
        target: 'https://saavn.sumit.co',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/saavn/, ''),
      },
    },
  },
})