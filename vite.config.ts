import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Im Entwicklungsmodus läuft die API getrennt (npm run server:dev)
    proxy: { '/api': 'http://localhost:3000' },
  },
})
