import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' ทำให้ใช้ได้กับ GitHub Pages ทุกชื่อ repo
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    rollupOptions: {
      output: {
        // แยกไลบรารีที่ไม่ค่อยเปลี่ยนไว้ไฟล์ของตัวเอง: อัปเดตเว็บแล้วมือถือที่เคยเปิดไม่ต้องโหลดส่วนนี้ใหม่
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('@supabase')) return 'supabase'
          if (/[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run)[\\/]/.test(id)) return 'react'
        },
      },
    },
  },
})
