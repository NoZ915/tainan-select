import { config } from 'dotenv'
import { fileURLToPath } from 'node:url'

config({ path: fileURLToPath(new URL('../.env.e2e.local', import.meta.url)) })

const frontendUrl = new URL(process.env.E2E_BASE_URL || 'http://localhost:5173')
const backendUrl = new URL(process.env.E2E_API_BASE_URL || 'http://localhost:3000/api')
const localHosts = ['localhost', '127.0.0.1', '[::1]']

for (const url of [frontendUrl, backendUrl]) {
  if (!localHosts.includes(url.hostname) || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('E2E 僅能對本機執行，請使用本機前後端與隔離資料庫')
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('E2E 網址不得包含帳密、查詢參數或錨點')
  }
}
if (frontendUrl.pathname !== '/' || backendUrl.pathname.replace(/\/$/, '') !== '/api') {
  throw new Error('E2E 前端網址須為 origin，API 網址須包含 /api')
}

export const frontendBaseUrl = frontendUrl.origin
export const apiOrigin = backendUrl.origin
export const apiBaseUrl = `${apiOrigin}/api`
