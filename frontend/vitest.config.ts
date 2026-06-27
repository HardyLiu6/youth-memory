import { defineConfig } from 'vitest/config'

// Vitest 独立配置，不引入 uni-app 的 vite 插件，避免构建逻辑干扰单元测试。
export default defineConfig({
  resolve: {
    alias: {
      '@': new URL('./src/', import.meta.url).pathname,
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.{spec,test}.ts'],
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
