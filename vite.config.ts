import process from 'node:process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const localApiRewritePattern = /^\/api\/dfe\/(admin\/serpro|serpro|revenue|accounting-imports|accounting-integrations|accounting)(?=\/|[?#]|$)/

function rewriteLocalApiPath(path: string) {
  return path.replace(localApiRewritePattern, '/api/$1')
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'DEV_')
  const apiTarget = env.DEV_API_TARGET?.trim() || 'http://localhost:8080'

  return {
    plugins: [react(), tailwindcss()],
    server: mode === 'development'
      ? {
          proxy: {
            '/api': {
              changeOrigin: true,
              rewrite: rewriteLocalApiPath,
              target: apiTarget,
            },
          },
        }
      : undefined,
  }
})
