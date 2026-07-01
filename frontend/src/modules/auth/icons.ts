/**
 * 认证模块图标（内联 SVG，避免引入额外图标库）
 * 统一 24x24 viewBox，stroke-width 1.6，currentColor 继承
 */

const wrap = (path: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`

export const iconMail = wrap('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>')

export const iconLock = wrap('<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>')

export const iconEye = wrap('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>')

export const iconEyeClose = wrap('<path d="M3 3l18 18M10.5 10.7a3 3 0 0 0 4.2 4.2M9.9 5.1A10 10 0 0 1 22 12c-1 1.8-2.3 3.3-3.8 4.4M6.1 6.2C3.7 7.7 2 10 2 12c1 1.8 2.4 3.4 4.1 4.6"/>')

export const iconShield = wrap('<path d="M12 2l8 4v6c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6l8-4z"/>')

export const iconWarning = wrap('<circle cx="12" cy="12" r="10"/><path d="M12 8v5M12 16h.01"/>')

export const iconUser = wrap('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>')

export const iconCap = wrap('<path d="M3 9l9-4 9 4-9 4-9-4z"/><path d="M7 11v5c0 1.5 2.5 3 5 3s5-1.5 5-3v-5"/>')

export const iconClass = wrap('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 4v16"/>')

export const iconMajor = wrap('<path d="M4 19V6a2 2 0 0 1 2-2h9l5 5v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M8 13h8M8 17h5"/>')

export const iconInvite = wrap('<path d="M3 8l9-5 9 5-9 5-9-5z"/><path d="M7 10v5c0 1.5 2.5 3 5 3s5-1.5 5-3v-5"/><path d="M21 8v6"/>')

export const iconCode = wrap('<path d="M3 6h18v12H3z"/><path d="M3 6l9 7 9-7"/>')

export const iconClock = wrap('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')

export const iconCheck = wrap('<path d="M5 12l5 5L20 7"/>')
