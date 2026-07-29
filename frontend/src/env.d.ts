/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL: string;
  /** 仅供本地开发回退使用的公开高德 Web Key */
  readonly VITE_AMAP_WEB_KEY: string;
  /** 是否输出高德地图脚本加载调试日志 */
  readonly VITE_AMAP_DEBUG: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.vue' {
  import { DefineComponent } from 'vue'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/ban-types
  const component: DefineComponent<{}, {}, any>
  export default component
}
