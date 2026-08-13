import type { IncomingMessage, ServerResponse } from 'node:http';
import { lstatSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from "vite";
import { isAmapToken } from './src/platform/amap-config';

type ConfigEnvironment = Record<string, string | undefined>;

const DEFAULT_API_PROXY_TARGET = 'http://127.0.0.1:8080';
const AMAP_SERVICE_PREFIX = '/_AMapService';
const AMAP_STYLE_PROXY_PATH = `${AMAP_SERVICE_PREFIX}/v4/map/styles`;
const AMAP_REST_PROXY_PATH = `${AMAP_SERVICE_PREFIX}/`;
const FRONTEND_ROOT = dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = resolve(FRONTEND_ROOT, '..');
const ROOT_ENV_PREFIXES = ['VITE_', 'API_PROXY_TARGET', 'AMAP_'];

interface AmapDevelopmentConfig {
  enabled: boolean;
  webKey: string;
  securityCode: string;
}

function firstConfiguredValue(...values: Array<string | undefined>): string | undefined {
  return values.map(value => value?.trim()).find(Boolean);
}

/** 解析仅供开发服务器使用的 API 代理目标：新变量优先，再兼容旧变量。 */
export function resolveApiProxyTarget(
  mode: string,
  cwd: string,
  shellEnvironment: ConfigEnvironment = process.env,
): string {
  const loadedEnvironment = loadEnv(mode, cwd, ROOT_ENV_PREFIXES);
  return firstConfiguredValue(
    shellEnvironment.API_PROXY_TARGET,
    loadedEnvironment.API_PROXY_TARGET,
    shellEnvironment.VITE_API_PROXY_TARGET,
    loadedEnvironment.VITE_API_PROXY_TARGET,
  ) || DEFAULT_API_PROXY_TARGET;
}

function configuredValue(
  name: string,
  shellEnvironment: ConfigEnvironment,
  loadedEnvironment: ConfigEnvironment,
): string | undefined {
  return shellEnvironment[name] !== undefined
    ? shellEnvironment[name]
    : loadedEnvironment[name];
}

function readAmapTokenFile(
  configuredPath: string,
  repositoryRoot: string,
  label: string,
): string {
  const tokenPath = isAbsolute(configuredPath)
    ? configuredPath
    : resolve(repositoryRoot, configuredPath);
  let stats;
  try {
    stats = lstatSync(tokenPath);
  } catch {
    throw new Error(`${label} file is unavailable`);
  }
  if (stats.isSymbolicLink() || !stats.isFile()) {
    throw new Error(`${label} must be a regular file, not a symbolic link`);
  }
  const token = readFileSync(tokenPath, 'utf8').replace(/\r?\n$/u, '');
  if (!isAmapToken(token)) throw new Error(`${label} file contains an invalid token`);
  return token;
}

/** 从根环境解析 Docker/Vite 共用的高德配置，安全码仅从普通文件读取。 */
export function resolveAmapDevelopmentConfig(
  mode: string,
  repositoryRoot: string,
  shellEnvironment: ConfigEnvironment = process.env,
): AmapDevelopmentConfig {
  const loadedEnvironment = loadEnv(mode, repositoryRoot, ROOT_ENV_PREFIXES);
  const enabled = configuredValue(
    'AMAP_ENABLED',
    shellEnvironment,
    loadedEnvironment,
  ) || 'false';
  if (enabled !== 'true' && enabled !== 'false') {
    throw new Error('AMAP_ENABLED must be either true or false');
  }
  if (enabled === 'false') {
    return { enabled: false, webKey: '', securityCode: '' };
  }

  const configuredWebKey = configuredValue(
    'AMAP_WEB_KEY',
    shellEnvironment,
    loadedEnvironment,
  ) || '';
  const configuredWebKeyFile = configuredValue(
    'AMAP_WEB_KEY_FILE',
    shellEnvironment,
    loadedEnvironment,
  ) || '';
  if (configuredWebKey && configuredWebKeyFile) {
    throw new Error('AMAP_WEB_KEY and AMAP_WEB_KEY_FILE cannot both be configured');
  }
  const webKey = configuredWebKeyFile
    ? readAmapTokenFile(configuredWebKeyFile, repositoryRoot, 'AMap Web Key')
    : configuredWebKey;
  if (!isAmapToken(webKey)) {
    throw new Error('AMAP_WEB_KEY or AMAP_WEB_KEY_FILE is missing or invalid');
  }

  const configuredSecretPath = configuredValue(
    'AMAP_SECURITY_CODE_FILE',
    shellEnvironment,
    loadedEnvironment,
  ) || '';
  if (!configuredSecretPath) {
    throw new Error('AMAP_SECURITY_CODE_FILE is missing');
  }
  const securityCode = readAmapTokenFile(
    configuredSecretPath,
    repositoryRoot,
    'AMap security code',
  );
  return { enabled: true, webKey, securityCode };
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
  const apiProxyTarget = resolveApiProxyTarget(mode, REPOSITORY_ROOT);
  const amapConfig = resolveAmapDevelopmentConfig(mode, REPOSITORY_ROOT);
  const amapProxy = amapConfig.enabled
    ? {
        [AMAP_STYLE_PROXY_PATH]: {
          target: 'https://webapi.amap.com',
          changeOrigin: true,
          secure: true,
          bypass: bypassUnsafeAmapMethod,
          rewrite: (path: string) => rewriteAmapServicePath(path, amapConfig.securityCode),
        },
        [AMAP_REST_PROXY_PATH]: {
          target: 'https://restapi.amap.com',
          changeOrigin: true,
          secure: true,
          bypass: bypassUnsafeAmapMethod,
          rewrite: (path: string) => rewriteAmapServicePath(path, amapConfig.securityCode),
        },
      }
    : {};

  // 是否运行在 HTTPS 反向代理（如 Cloud Studio）之后
  // 通过环境变量显式开启，避免本地 http 开发受影响
  const behindHttpsProxy = process.env.VITE_BEHIND_HTTPS_PROXY === 'true';

  return {
    envDir: REPOSITORY_ROOT,
    define: {
      'import.meta.env.VITE_AMAP_WEB_KEY': JSON.stringify(
        amapConfig.enabled ? amapConfig.webKey : '',
      ),
    },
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
