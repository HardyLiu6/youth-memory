import { defineConfig, loadEnv } from "vite";

type ConfigEnvironment = Record<string, string | undefined>;

const DEFAULT_API_PROXY_TARGET = 'http://127.0.0.1:8080';

function firstConfiguredValue(...values: Array<string | undefined>): string | undefined {
  return values.map(value => value?.trim()).find(Boolean);
}

/** 解析仅供开发服务器使用的 API 代理目标，并保持 shell 配置优先。 */
export function resolveApiProxyTarget(
  mode: string,
  cwd: string,
  shellEnvironment: ConfigEnvironment = process.env,
): string {
  const loadedEnvironment = loadEnv(mode, cwd, '');
  return firstConfiguredValue(
    shellEnvironment.API_PROXY_TARGET,
    loadedEnvironment.API_PROXY_TARGET,
    shellEnvironment.VITE_API_PROXY_TARGET,
    loadedEnvironment.VITE_API_PROXY_TARGET,
  ) || DEFAULT_API_PROXY_TARGET;
}

// https://vitejs.dev/config/
export default defineConfig(async ({ mode }) => {
  const uniPlugin = (await import("@dcloudio/vite-plugin-uni")).default;
  const uni = (uniPlugin as any).default ?? uniPlugin;
  const UnoCSS = (await import("unocss/vite")).default;
  const isTest = mode === 'test' || process.env.VITEST === 'true';
  const apiProxyTarget = resolveApiProxyTarget(mode, process.cwd());

  // 是否运行在 HTTPS 反向代理（如 Cloud Studio）之后
  // 通过环境变量显式开启，避免本地 http 开发受影响
  const behindHttpsProxy = process.env.VITE_BEHIND_HTTPS_PROXY === 'true';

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
      // 允许任意主机名访问（Cloud Studio 转发域名非 localhost）
      allowedHosts: 'all',
      // 在 HTTPS 反向代理下：HMR 走 wss，避免混合内容被浏览器拦截
      // 本地 http 开发保持 ws 协议
      hmr: isTest
        ? false
        : behindHttpsProxy
          ? { protocol: 'wss', clientPort: 443 }
          : undefined,
      // uni-app 部分 ws 在测试环境关闭
      ws: isTest ? false : undefined,
      proxy: {
        '/api/v1': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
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
