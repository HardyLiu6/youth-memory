import { defineConfig } from "vite";

// https://vitejs.dev/config/
export default defineConfig(async ({ mode }) => {
  const uniPlugin = (await import("@dcloudio/vite-plugin-uni")).default;
  const uni = (uniPlugin as any).default ?? uniPlugin;
  const UnoCSS = (await import("unocss/vite")).default;
  const isTest = mode === 'test' || process.env.VITEST === 'true';

  return {
    plugins: [uni(), UnoCSS()],
    css: {
      preprocessorOptions: {
        scss: {
          quietDeps: true,
          silenceDeprecations: [
            'legacy-js-api',
            'import',
            'global-builtin',
            'if-function',
          ],
        },
      },
    },
    server: {
      host: '0.0.0.0',
      hmr: isTest ? false : undefined,
      ws: isTest ? false : undefined,
      headers: {
        // 防止 MIME 类型嗅探
        'X-Content-Type-Options': 'nosniff',
        // 防止点击劫持
        'X-Frame-Options': 'DENY',
        // 控制 Referer 信息泄露
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      },
    },
  };
});
