/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL: string;
  readonly VITE_AMAP_WEB_KEY: string;
  /** 高德安全密钥（开发环境明文，生产环境用代理服务器替代） */
  readonly VITE_AMAP_SECURITY_CODE: string;
  /** 高德代理服务器地址（生产环境推荐，密钥不暴露在前端） */
  readonly VITE_AMAP_SERVICE_HOST: string;
  /** 是否输出高德地图脚本加载调试日志 */
  readonly VITE_AMAP_DEBUG: string;
  /** 是否启用 mock 数据演示（后端未就绪时使用） */
  readonly VITE_USE_MOCK: string;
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
