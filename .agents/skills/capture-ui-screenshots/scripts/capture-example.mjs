// 畫面前後對照的參考腳本：複製到暫存資料夾後依本次畫面調整 SCENES，不要直接在 repo 內執行或輸出截圖。
// 用法：node capture-example.mjs
// 需要的環境變數：
//   PLAYWRIGHT_MODULE  專案 frontend/node_modules/playwright/index.mjs 的絕對路徑
//   OUT_DIR            截圖輸出資料夾（暫存資料夾內）
//   BEFORE_URL         「之前」版本的前端網址，例如 http://localhost:5175
//   AFTER_URL          目前版本的前端網址，例如 http://localhost:5173
//   API_URL            本機後端網址，例如 http://localhost:8080
//   ALLOWED_ORIGIN     後端 CORS 允許的前端網址，通常與 AFTER_URL 相同

const {
  PLAYWRIGHT_MODULE,
  OUT_DIR,
  BEFORE_URL,
  AFTER_URL,
  API_URL,
  ALLOWED_ORIGIN = AFTER_URL,
} = process.env

for (const [name, value] of Object.entries({ PLAYWRIGHT_MODULE, OUT_DIR, BEFORE_URL, AFTER_URL, API_URL })) {
  if (!value) throw new Error(`缺少環境變數 ${name}`)
}

const { chromium } = await import(PLAYWRIGHT_MODULE)

const VERSIONS = [
  { name: 'before', baseUrl: BEFORE_URL },
  { name: 'after', baseUrl: AFTER_URL },
]

const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 900 }, isMobile: false },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true },
}

// 每個畫面：在哪個寬度、做哪些操作、怎麼截圖。前後版本執行同一組操作。
const SCENES = [
  {
    name: 'desktop-timetable',
    device: 'desktop',
    path: '/timetable',
    async run(page, shot) {
      await addGuestCourses(page, 3)
      await shot({ fullPage: true })
    },
  },
  {
    name: 'mobile-timetable',
    device: 'mobile',
    path: '/timetable',
    async run(page, shot) {
      await addGuestCourses(page, 3)
      await shot({ fullPage: true })
    },
  },
]

// 範例操作：從「搜尋加入課程」開啟排課視窗，依序加入前幾門課後關閉視窗。
async function addGuestCourses(page, count) {
  await page.getByRole('button', { name: '搜尋加入課程' }).click()
  await page.waitForTimeout(1500)
  for (let index = 0; index < count; index += 1) {
    await page.getByRole('button', { name: '加入課表', exact: true }).first().click()
    await page.waitForTimeout(900)
  }
  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
}

// 截圖前移開滑鼠並移除焦點外框，避免留下 hover 與 focus 痕跡；通知改用 screenshot 的 style 選項在截圖當下隱藏（通知有進出場動畫，點關閉不穩定）。
const HIDE_NOTIFICATIONS_STYLE = '.mantine-Notifications-root { visibility: hidden !important; }'

async function settleForScreenshot(page) {
  await page.mouse.move(0, 0)
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur())
  await page.waitForTimeout(300)
}

const browser = await chromium.launch({ channel: 'chrome' })

async function openPage(version, device, path) {
  const { viewport, isMobile } = VIEWPORTS[device]
  const context = await browser.newContext({ viewport, isMobile, hasTouch: isMobile, deviceScaleFactor: 2 })
  const pageOrigin = new URL(version.baseUrl).origin

  await context.route(`${API_URL}/**`, async (route) => {
    const request = route.request()
    const corsHeaders = {
      'access-control-allow-origin': pageOrigin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    }

    // 截圖不寫入後端：預檢與所有非 GET 請求都在瀏覽器端直接回應。
    if (request.method() !== 'GET') {
      const isPreflight = request.method() === 'OPTIONS'
      await route.fulfill({
        status: isPreflight ? 204 : 200,
        headers: { ...corsHeaders, 'content-type': 'application/json' },
        body: isPreflight ? '' : '{}',
      })
      return
    }

    // 後端 CORS 只允許設定的前端網址，轉送時改寫來源，回應再補上目前頁面的來源。
    const response = await route.fetch({
      headers: { ...request.headers(), origin: ALLOWED_ORIGIN, referer: `${ALLOWED_ORIGIN}/` },
    })
    await route.fulfill({ response, headers: { ...response.headers(), ...corsHeaders } })
  })

  const page = await context.newPage()
  await page.goto(`${version.baseUrl}${path}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  return { context, page }
}

for (const scene of SCENES) {
  for (const version of VERSIONS) {
    const { context, page } = await openPage(version, scene.device, scene.path)
    const shot = async ({ keepNotifications = false, ...options } = {}) => {
      await settleForScreenshot(page)
      await page.screenshot({
        path: `${OUT_DIR}/${version.name}-${scene.name}.png`,
        ...(keepNotifications ? {} : { style: HIDE_NOTIFICATIONS_STYLE }),
        ...options,
      })
    }
    await scene.run(page, shot)
    await context.close()
    console.log(`已截取 ${version.name}-${scene.name}.png`)
  }
}

await browser.close()
