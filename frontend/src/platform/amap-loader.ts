/**
 * 高德 JS API H5 加载器。
 *
 * 地图渲染与定位辅助都会用到同一个脚本与安全配置，所以这里仅负责
 * SDK 加载和插件就绪，不承载任何业务规则。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    AMap?: any;
    _AMapSecurityConfig?: {
      securityJsCode?: string;
      serviceHost?: string;
    };
  }
}

const AMAP_JS_API = 'https://webapi.amap.com/maps?v=2.0';
const SCRIPT_TIMEOUT = 10000;
const PLUGIN_TIMEOUT = 8000;

let amapLoaderPromise: Promise<any> | null = null;
let callbackId = 0;

/** 在加载高德脚本前设置安全密钥 */
function setupSecurityConfig() {
  if (typeof window === 'undefined') return;
  if (window._AMapSecurityConfig) return;
  const securityJsCode = import.meta.env.VITE_AMAP_SECURITY_CODE?.trim();
  const serviceHost = import.meta.env.VITE_AMAP_SERVICE_HOST?.trim();
  window._AMapSecurityConfig = {};
  if (serviceHost) {
    // 生产环境：代理服务器转发，密钥不暴露在前端
    window._AMapSecurityConfig.serviceHost = serviceHost;
  } else if (securityJsCode) {
    // 开发环境：明文安全密钥
    window._AMapSecurityConfig.securityJsCode = securityJsCode;
  }
}

function isAmapDebugEnabled(): boolean {
  return import.meta.env.VITE_AMAP_DEBUG === 'true';
}

/** 动态加载高德 JS API（使用 callback + onload 双保险） */
export function loadAmapSdk(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('非浏览器环境'));
  if (window.AMap) return Promise.resolve(window.AMap);
  if (amapLoaderPromise) return amapLoaderPromise;

  amapLoaderPromise = new Promise((resolve, reject) => {
    const key = import.meta.env.VITE_AMAP_WEB_KEY?.trim();
    if (!key) {
      reject(new Error('缺少 VITE_AMAP_WEB_KEY 配置'));
      return;
    }

    // 必须在脚本加载前设置安全密钥
    setupSecurityConfig();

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
    script.src = `${AMAP_JS_API}&key=${key}&callback=${cbName}`;
    // 显式开启时才输出带掩码脚本 URL，避免开发控制台常驻噪声。
    if (isAmapDebugEnabled()) {
      const maskedKey = `${key.slice(0, 4)}****${key.slice(-4)}`;
      // eslint-disable-next-line no-console
      console.log('[AMap] loading script:', `${AMAP_JS_API}&key=${maskedKey}&callback=${cbName}`);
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
