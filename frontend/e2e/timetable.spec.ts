import { expect, test, type Page, type Route } from '@playwright/test'

const SEMESTER = '115-2'
const GUEST_TIMETABLE_STORAGE_KEY = 'tainan-select:guest-timetable:v1'

const makeCourse = (id: number) => ({
  id,
  course_name: `測試課程 ${id}`,
  department: '測試學系',
  instructor: '測試老師',
  course_room: 'A101',
  course_time: '星期一，節次1、2',
  credit_hours: 2,
  semester: SEMESTER,
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
  course_type: '一般',
  class_name: null,
  review_count: 0,
  interests_count: 0,
  view_count: 0,
  timeslots: [{ dayOfWeek: 1, startPeriod: '1', endPeriod: '2', startMin: 430, endMin: 530 }],
})

const timetableCourse = {
  id: 1,
  name: '測試課程 1',
  semester: SEMESTER,
  department: '測試學系',
  instructor: '測試老師',
  room: 'A101',
  courseTime: '星期一，節次1、2',
}

type ApiHandler = (url: URL, route: Route) => Promise<unknown> | unknown

// 所有 /api 請求都在瀏覽器端回應，不連到後端；handler 回傳 undefined 時使用共用的預設資料。
const mockApi = async (page: Page, handler: ApiHandler = () => undefined) => {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/api/')) {
      const handled = await handler(url, route)
      if (handled === 'fulfilled') return
      if (handled !== undefined) return route.fulfill({ json: handled })
      if (url.pathname.endsWith('/semesters')) return route.fulfill({ json: { items: [SEMESTER] } })
      if (url.pathname.endsWith('/api/courses')) {
        return route.fulfill({ json: { courses: [makeCourse(1)], pagination: { totalPages: 1, totalItems: 1, currentPage: 1 } } })
      }
      if (url.pathname.includes('/auth/')) return route.fulfill({ json: { authenticated: false } })
      return route.fulfill({ json: {} })
    }
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue()
    return route.abort()
  })
}

const mockAuthenticatedApi = (page: Page, handler: ApiHandler) => mockApi(page, (url, route) => {
  if (url.pathname.includes('/auth/')) {
    return {
      authenticated: true,
      session_scope: 'session:e2e',
      user: { id: 1, name: '測試同學', created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z' },
    }
  }
  return handler(url, route)
})

test.describe('手機版排課視窗', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('訪客課表損毀時，搜尋分頁直接顯示無法加入的原因', async ({ page }) => {
    await page.addInitScript((key) => window.localStorage.setItem(key, '{broken'), GUEST_TIMETABLE_STORAGE_KEY)
    await mockApi(page)
    await page.goto('/timetable')
    await page.getByRole('button', { name: '搜尋加入課程' }).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('tab', { name: '搜尋課程' })).toHaveAttribute('aria-selected', 'true')
    await expect(dialog.getByRole('button', { name: '加入課表', exact: true }).first()).toBeDisabled()
    await expect(dialog.getByText('裝置上的課表資料已損毀，暫時無法讀取或修改，以免覆蓋其他學期的資料。')).toBeVisible()
  })

  test('帳號課表載入失敗時，搜尋分頁也能看到原因並重試', async ({ page }) => {
    // 課表頁與排課視窗共用同一個查詢；先成功載入，之後重新抓取失敗，才是排課視窗會遇到的失敗狀態。
    await page.clock.install({ time: new Date('2027-01-04T09:00:00+08:00') })
    let failTimetable = false
    await mockAuthenticatedApi(page, async (url, route) => {
      if (url.pathname.endsWith('/api/timetables/items')) return { items: [] }
      if (url.pathname.endsWith('/api/timetables')) {
        if (failTimetable) {
          await route.fulfill({ status: 500, json: { message: '測試失敗' } })
          return 'fulfilled'
        }
        return { timetable: { id: 1, semester: SEMESTER }, items: [] }
      }
      return undefined
    })
    await page.goto('/timetable')
    await expect(page.getByRole('button', { name: '搜尋加入課程' })).toBeVisible()

    failTimetable = true
    await page.clock.fastForward('03:00')
    await page.getByRole('button', { name: '搜尋加入課程' }).click()
    const dialog = page.getByRole('dialog')
    const errorText = dialog.getByText('帳號課表載入失敗，無法確認目前排課。')
    await expect.poll(async () => {
      await page.clock.fastForward(10_000)
      return errorText.isVisible()
    }).toBe(true)

    await expect(dialog.getByRole('tab', { name: '搜尋課程' })).toHaveAttribute('aria-selected', 'true')
    await expect(dialog.getByRole('button', { name: '加入課表', exact: true }).first()).toBeDisabled()

    failTimetable = false
    await dialog.getByRole('button', { name: '重試' }).click()
    await expect(errorText).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: '加入課表', exact: true }).first()).toBeEnabled()
  })

  test('星期分頁的名稱包含節數與今天', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-01-04T09:00:00+08:00'))
    await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [
      GUEST_TIMETABLE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        semesters: {
          [SEMESTER]: [{
            course: timetableCourse,
            timeslots: makeCourse(1).timeslots,
            addedAt: '2026-12-01T00:00:00.000Z',
          }],
        },
      }),
    ])
    await mockApi(page)
    await page.goto('/timetable')

    await expect(page.getByRole('tab', { name: '星期一（今天），2 節課' })).toBeVisible()
    await expect(page.getByRole('tab', { name: '星期二，沒有排課' })).toBeVisible()
  })
})

test('帳號課程清單載入中與失敗時，不顯示零門課與空課表', async ({ page }) => {
  let releaseItems: () => void = () => {}
  const itemsReleased = new Promise<void>((resolve) => { releaseItems = resolve })
  let failItems = false
  const addedItem = { timetableId: 1, semester: SEMESTER, hasTimeslots: true, course: timetableCourse }

  await mockAuthenticatedApi(page, async (url, route) => {
    if (url.pathname.endsWith('/api/timetables/items')) {
      if (failItems) {
        await route.fulfill({ status: 500, json: { message: '測試失敗' } })
        return 'fulfilled'
      }
      await itemsReleased
      return { items: [addedItem] }
    }
    if (url.pathname.endsWith('/api/timetables')) {
      return { timetable: { id: 1, semester: SEMESTER }, items: [{ course: timetableCourse, timeslots: makeCourse(1).timeslots }] }
    }
    return undefined
  })
  await page.goto('/timetable')

  await expect(page.getByText('已排課程 1')).toBeVisible()
  await expect(page.getByText('正在載入課程清單...')).toBeVisible()
  await expect(page.getByText('0 門')).toHaveCount(0)
  await expect(page.getByText('此學期課表目前沒有課程。')).toHaveCount(0)

  releaseItems()
  await expect(page.getByText('正在載入課程清單...')).toHaveCount(0)
  await expect(page.getByText('1 門', { exact: true })).toBeVisible()
  await expect(page.getByText('測試課程 1').last()).toBeVisible()

  failItems = true
  await page.reload()
  await expect(page.getByText('課程清單載入失敗，請按上方的「重新載入」再試一次。')).toBeVisible()
  await expect(page.getByText('0 門')).toHaveCount(0)
  await expect(page.getByText('此學期課表目前沒有課程。')).toHaveCount(0)
})
