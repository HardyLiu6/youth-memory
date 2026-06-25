import { defineConfig } from 'unocss'
import { presetUni } from '@uni-helper/unocss-preset-uni'

export default defineConfig({
  presets: [
    presetUni({
      attributify: false,
    }),
  ],
  shortcuts: {
    'ym-page': 'min-h-screen bg-[#f8f5ef] px-4 py-4',
    'ym-card': 'bg-white rounded-2xl p-4 shadow-sm',
    'ym-title': 'text-xl font-600 text-[#2f2a25]',
    'ym-subtitle': 'text-sm text-[#8a8178]',
    'ym-section': 'mt-5 mb-3',
    'ym-row-between': 'flex items-center justify-between',
    'ym-safe-bottom': 'pb-safe',
  },
  theme: {
    colors: {
      ym: {
        primary: '#8b5e3c',
        paper: '#f8f5ef',
        ink: '#2f2a25',
        muted: '#8a8178',
        film: '#c46f3f',
        blue: '#4f6f8f',
        green: '#6f8b68',
      },
    },
  },
})
