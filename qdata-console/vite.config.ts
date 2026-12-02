import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd())
  const apiTarget = env.VITE_PROXY_API || 'http://localhost:8080'
  const aiTarget = env.VITE_PROXY_AI || 'http://localhost:8087'

  return {
    plugins: [vue()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: Number(env.VITE_PORT || 82),
      host: true,
      proxy: {
        // qdata-server (8080). Rewrite strips the /api prefix so backend sees /system/user/list
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api/, ''),
        },
        // qdata-ai standalone service (8087)
        '/ai-api': {
          target: aiTarget,
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/ai-api/, ''),
        },
      },
    },
    build: {
      target: 'es2020',
      sourcemap: false,
      chunkSizeWarningLimit: 1200,
    },
  }
})
