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
  },
})
