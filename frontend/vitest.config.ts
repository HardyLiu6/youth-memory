import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import type { Plugin } from 'vite'

function suppressSandboxWebSocketWarning(): Plugin {
  return {
    name: 'ym:suppress-sandbox-websocket-warning',
    configResolved(config) {
      const error = config.logger.error.bind(config.logger)

      config.logger.error = (message, options) => {
        if (
          typeof message === 'string'
          && message.includes('WebSocket server error:')
          && message.includes('listen EPERM')
        ) {
          return
        }

        error(message, options)
      }
    },
  }
}

// Vitest 独立配置，不引入 uni-app 的 vite 插件，避免构建逻辑干扰单元测试。
export default defineConfig({
  plugins: [vue(), suppressSandboxWebSocketWarning()],
  resolve: {
    alias: {
      '@': new URL('./src/', import.meta.url).pathname,
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.{spec,test}.ts', 'api-proxy-target.spec.ts'],
    setupFiles: ['./vitest.setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      reportsDirectory: './coverage',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.spec.ts',
        'src/**/*.test.ts',
        'src/**/*.d.ts',
        'src/types/**',
        'src/platform/map/types.ts',
        'src/platform/map/index.ts',
        'src/main.ts',
        'src/stores/index.ts',
        'src/api/index.ts',
        'src/utils/index.ts',
      ],
    },
  },
})
