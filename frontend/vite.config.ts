import { defineConfig } from "vite";
import uni from "@dcloudio/vite-plugin-uni";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [uni()],
  server: {
    headers: {
      // 防止 MIME 类型嗅探
      'X-Content-Type-Options': 'nosniff',
      // 防止点击劫持
      'X-Frame-Options': 'DENY',
      // 控制 Referer 信息泄露
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  },
});
