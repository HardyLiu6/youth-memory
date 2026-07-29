/**
 * 高德 JS API H5 加载器。
 *
 * 地图渲染与定位辅助都会用到同一个脚本与安全配置，所以这里仅负责
 * SDK 加载和插件就绪，不承载任何业务规则。
 */

import { isAmapToken } from './amap-config';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface YouthMemoryRuntimeConfig {
  readonly amapEnabled: boolean;
  readonly amapWebKey: string;
  readonly amapServiceHost: '/_AMapService';
}

declare global {
  interface Window {
    AMap?: any;
    _AMapSecurityConfig?: {
      serviceHost?: string;
    };
    __YM_RUNTIME_CONFIG__?: unknown;
  }
}

const AMAP_JS_API = 'https://webapi.amap.com/maps';
const DEVELOPMENT_AMAP_SERVICE_HOST = '/_AMapService';
const SCRIPT_TIMEOUT = 10000;
const PLUGIN_TIMEOUT = 8000;

let amapLoaderPromise: Promise<any> | null = null;
let callbackId = 0;

interface AmapClientConfig {
  enabled: boolean;
  webKey: string;
  serviceHost: string;
}

function parseRuntimeConfig(value: unknown): YouthMemoryRuntimeConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.amapEnabled !== 'boolean') return null;
  if (candidate.amapServiceHost !== DEVELOPMENT_AMAP_SERVICE_HOST) return null;
  if (candidate.amapEnabled) {
    if (!isAmapToken(candidate.amapWebKey)) return null;
  } else if (candidate.amapWebKey !== '') {
    return null;
  }
  return {
    amapEnabled: candidate.amapEnabled,
    amapWebKey: candidate.amapWebKey as string,
    amapServiceHost: DEVELOPMENT_AMAP_SERVICE_HOST,
  };
}

function resolveAmapClientConfig(): AmapClientConfig | null {
  const runtimeValue = window.__YM_RUNTIME_CONFIG__;
  if (runtimeValue !== undefined) {
    const runtimeConfig = parseRuntimeConfig(runtimeValue);
    if (!runtimeConfig) return null;
    return {
      enabled: runtimeConfig.amapEnabled,
      webKey: runtimeConfig.amapWebKey,
      serviceHost: runtimeConfig.amapServiceHost,
    };
  }

  if (import.meta.env.DEV) {
    const webKey = import.meta.env.VITE_AMAP_WEB_KEY?.trim() || '';
    return {
      enabled: true,
      webKey: isAmapToken(webKey) ? webKey : '',
      serviceHost: DEVELOPMENT_AMAP_SERVICE_HOST,
    };
  }

  return {
    enabled: false,
    webKey: '',
    serviceHost: '',
  };
}

/** 在加载高德脚本前只设置同源服务代理地址。 */
function setupSecurityConfig(serviceHost: string) {
  if (typeof window === 'undefined') return;
  window._AMapSecurityConfig = serviceHost ? { serviceHost } : {};
}

function isAmapDebugEnabled(): boolean {
  return import.meta.env.VITE_AMAP_DEBUG === 'true';
}

/** 动态加载高德 JS API（使用 callback + onload 双保险） */
export function loadAmapSdk(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('非浏览器环境'));
  const config = resolveAmapClientConfig();
  if (!config) return Promise.reject(new Error('高德地图运行时配置无效'));
  if (!config.enabled) return Promise.reject(new Error('高德地图未启用'));
  if (window.AMap) return Promise.resolve(window.AMap);
  if (!config.webKey) return Promise.reject(new Error('缺少高德地图 Web Key 配置'));
  if (amapLoaderPromise) return amapLoaderPromise;

  amapLoaderPromise = new Promise((resolve, reject) => {
    // 必须在脚本加载前设置同源服务代理。
    setupSecurityConfig(config.serviceHost);

    const id = ++callbackId;
    const cbName = `__amapLoaderCallback${id}`;
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('高德地图脚本加载超时'));
    }, SCRIPT_TIMEOUT);

    const script = document.createElement('script');

    function cleanup() {
      clearTimeout(timeout);
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
      delete (window as any)[cbName];
      const existing = document.getElementById(script.id);
      if (existing) existing.remove();
    }

    (window as any)[cbName] = () => {
      cleanup();
      if (window.AMap) resolve(window.AMap);
      else reject(new Error('高德地图未就绪'));
    };

    script.id = `amap-loader-${id}`;
    script.async = false;
    const scriptUrl = new URL(AMAP_JS_API);
    scriptUrl.searchParams.set('v', '2.0');
    scriptUrl.searchParams.set('key', config.webKey);
    scriptUrl.searchParams.set('callback', cbName);
    script.src = scriptUrl.toString();
    // 显式开启时才输出带掩码脚本 URL，避免开发控制台常驻噪声。
    if (isAmapDebugEnabled()) {
      const maskedKey = `${config.webKey.slice(0, 4)}****${config.webKey.slice(-4)}`;
      const maskedUrl = new URL(scriptUrl);
      maskedUrl.searchParams.set('key', maskedKey);
      // eslint-disable-next-line no-console
      console.log('[AMap] loading script:', maskedUrl.toString());
    }
    script.onerror = () => {
      cleanup();
      reject(new Error('高德地图脚本加载失败'));
    };
    script.onload = () => {
      // 若 callback 未被触发，兜底检查
      if (window.AMap) {
        cleanup();
        resolve(window.AMap);
      }
    };
    document.head.appendChild(script);
  }).catch((err) => {
    amapLoaderPromise = null;
    throw err;
  });

  return amapLoaderPromise;
}

export async function loadAmapPlugins(plugins: string | string[]): Promise<any> {
  const AMap = await loadAmapSdk();
  const pluginNames = Array.isArray(plugins) ? plugins : [plugins];
  const pending = pluginNames.filter(Boolean);
  if (!pending.length) return AMap;
  if (typeof AMap.plugin !== 'function') {
    throw new Error('高德插件加载器不可用');
  }

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('高德插件加载超时'));
    }, PLUGIN_TIMEOUT);

    AMap.plugin(pending, () => {
      clearTimeout(timeout);
      resolve();
    });
  });

  return AMap;
}
