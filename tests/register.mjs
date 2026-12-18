// ให้ Node import โมดูลใน src/ แบบเดียวกับ Vite: './config' → './config.js'
import { register } from 'node:module'
register('./resolve.mjs', import.meta.url)
