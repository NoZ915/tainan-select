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

// 確認過後端只讀取、不寫入的 GET（路徑不含網域）。其他請求都不送到後端。
// 新增前先查後端 controller 與 service：例如 GET /api/courses/:id 會記錄瀏覽，GET /api/timetables 會找不到就建立課表。
const READ_ONLY_GET_ROUTES = [
  /^\/api\/auth\/(status|checkStatus)$/,
  /^\/api\/semesters\/?$/,
  /^\/api\/stats\/?$/,
  /^\/api\/reactions\/presets$/,
  /^\/api\/courses\/?$/,
  /^\/api\/courses\/getAll(Departments|Academies|ClassNames)$/,
  /^\/api\/reviews\/(getLatestReviewsPage|getLatestReviews)$/,
  /^\/api\/reviews\/\d+(\/reactions|\/comments)?$/,
  /^\/api\/feature-requests\/?$/,
  /^\/(reactions|avatars)\//,
]

// 轉送時拿掉的 header：不帶登入 cookie，也不帶匿名瀏覽識別碼，後端就不會記錄瀏覽或建立帳號資料。
const STRIPPED_REQUEST_HEADERS = ['cookie', 'x-analytics-client-id']

// 每個畫面：在哪個寬度、做哪些操作、怎麼截圖。前後版本執行同一組操作。
// mocks：不送到後端、直接在瀏覽器回應的 API，鍵為「方法 路徑」，例如 'GET /api/timetables/items'。
// 需要課程詳情或登入後的帳號課表時，在這裡給假資料，不要把該路徑加進 READ_ONLY_GET_ROUTES。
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

async function openPage(version, device, path, mocks = {}) {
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

    const method = request.method()
    const { pathname } = new URL(request.url())
    const jsonHeaders = { ...corsHeaders, 'content-type': 'application/json' }

    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders, body: '' })
      return
    }

    const mock = mocks[`${method} ${pathname}`]
    if (mock) {
      const { status = 200, body = {} } = typeof mock === 'function' ? await mock(request) : mock
      await route.fulfill({ status, headers: jsonHeaders, body: JSON.stringify(body) })
      return
    }

    // 截圖不寫入後端：非 GET，以及不在唯讀清單內的 GET，都在瀏覽器端直接回應。
    if (method !== 'GET' || !READ_ONLY_GET_ROUTES.some((pattern) => pattern.test(pathname))) {
      if (method === 'GET') console.warn(`未轉送 GET ${pathname}：不在唯讀清單內，需要時請在 SCENES 的 mocks 提供假資料`)
      await route.fulfill({
        status: method === 'GET' ? 404 : 200,
        headers: jsonHeaders,
        body: method === 'GET' ? JSON.stringify({ message: '截圖時未轉送此請求' }) : '{}',
      })
      return
    }

    // 後端 CORS 只允許設定的前端網址，轉送時改寫來源，回應再補上目前頁面的來源。
    const forwardedHeaders = Object.fromEntries(
      Object.entries(request.headers()).filter(([name]) => !STRIPPED_REQUEST_HEADERS.includes(name)),
    )
    const response = await route.fetch({
      headers: { ...forwardedHeaders, origin: ALLOWED_ORIGIN, referer: `${ALLOWED_ORIGIN}/` },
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
    const { context, page } = await openPage(version, scene.device, scene.path, scene.mocks)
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
