import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv } from "vite";
import { isAmapToken } from './src/platform/amap-config';

type ConfigEnvironment = Record<string, string | undefined>;

const DEFAULT_API_PROXY_TARGET = 'http://127.0.0.1:8080';
const AMAP_SERVICE_PREFIX = '/_AMapService';
const AMAP_STYLE_PROXY_PATH = `${AMAP_SERVICE_PREFIX}/v4/map/styles`;
const AMAP_REST_PROXY_PATH = `${AMAP_SERVICE_PREFIX}/`;

function firstConfiguredValue(...values: Array<string | undefined>): string | undefined {
  return values.map(value => value?.trim()).find(Boolean);
}

/** 解析仅供开发服务器使用的 API 代理目标：新变量优先，再兼容旧变量。 */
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

/** 解析仅供 Vite 服务端代理读取的高德安全码，不读取任何 VITE_ 前缀变量。 */
export function resolveAmapSecurityCode(
  mode: string,
  cwd: string,
  shellEnvironment: ConfigEnvironment = process.env,
): string {
  const loadedEnvironment = loadEnv(mode, cwd, '');
  const candidate = shellEnvironment.AMAP_SECURITY_CODE
    ?? loadedEnvironment.AMAP_SECURITY_CODE;
  return isAmapToken(candidate) ? candidate : '';
}

function rewriteAmapServicePath(path: string, securityCode: string): string {
  const url = new URL(path, 'https://amap-proxy.invalid');
  url.pathname = url.pathname.replace(/^\/_AMapService/, '') || '/';
  url.searchParams.delete('jscode');
  if (securityCode) url.searchParams.set('jscode', securityCode);
  return `${url.pathname}${url.search}`;
}

function bypassUnsafeAmapMethod(
  request: IncomingMessage,
  response: ServerResponse | undefined,
): string | undefined {
  const method = request.method?.toUpperCase();
  if (method === 'GET' || method === 'HEAD') return undefined;
  if (!response) return request.url || AMAP_SERVICE_PREFIX;

  response.statusCode = 405;
  response.setHeader('Allow', 'GET, HEAD');
  response.setHeader('Content-Type', 'text/plain; charset=utf-8');
  response.end('Method Not Allowed');
  // Vite 检测到字符串后会在 writableEnded 时停止后续代理。
  return request.url || AMAP_SERVICE_PREFIX;
}

// https://vitejs.dev/config/
export default defineConfig(async ({ mode }) => {
  const uniPlugin = (await import("@dcloudio/vite-plugin-uni")).default;
  const uni = (uniPlugin as any).default ?? uniPlugin;
  const UnoCSS = (await import("unocss/vite")).default;
  const isTest = mode === 'test' || process.env.VITEST === 'true';
  const apiProxyTarget = resolveApiProxyTarget(mode, process.cwd());
  const amapSecurityCode = resolveAmapSecurityCode(mode, process.cwd());
  const amapProxy = amapSecurityCode
    ? {
        [AMAP_STYLE_PROXY_PATH]: {
          target: 'https://webapi.amap.com',
          changeOrigin: true,
          secure: true,
          bypass: bypassUnsafeAmapMethod,
          rewrite: (path: string) => rewriteAmapServicePath(path, amapSecurityCode),
        },
        [AMAP_REST_PROXY_PATH]: {
          target: 'https://restapi.amap.com',
          changeOrigin: true,
          secure: true,
          bypass: bypassUnsafeAmapMethod,
          rewrite: (path: string) => rewriteAmapServicePath(path, amapSecurityCode),
        },
      }
    : {};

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
        ...amapProxy,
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
