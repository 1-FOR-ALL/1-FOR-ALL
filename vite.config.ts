/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    // 只跑 vitest 寫的 .ts／.tsx 測試；其他模組用 node:test 寫的 .mjs 測試另外執行
    include: ['**/*.test.{ts,tsx}'],
    // 測試預設不使用後端 API：本機的 .env.local 設了後端網址也不影響；要測後端模式的測試自己用 vi.stubEnv 設定
    env: { VITE_API_BASE_URL: '' },
  },
})
