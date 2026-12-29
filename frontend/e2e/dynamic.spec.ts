import { expect, test } from '@playwright/test'

const makeReview = (id: number) => ({
  id, course_id: id, gain: 4, sweetness: 4, coolness: 4,
  comment: `測試選課心得 ${id}`, favorites: 0, comment_count: 0,
  reactions: { counts: {}, myReactions: [] }, is_owner: false,
  created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z',
  UserModel: { name: '測試同學', avatar: '' },
  course: { id, course_name: `測試課程 ${id}`, instructor: '測試老師', semester: '115-1' },
})

for (const width of [390, 1280]) {
  test(`動態接續、重試與底部彩蛋（${width}px）`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    let failNext = true
    let nextRequests = 0
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.pathname.startsWith('/api/')) {
        let body: unknown = {}
        if (url.pathname.endsWith('/getLatestReviewsPage')) {
          if (url.searchParams.has('cursor')) {
            nextRequests++
            expect(url.searchParams.get('cursor')).toBe('next-page')
            if (failNext) return route.fulfill({ status: 500, json: { message: '測試失敗' } })
            body = { items: [makeReview(11)], nextCursor: null }
          } else {
            body = { items: Array.from({ length: 10 }, (_, i) => makeReview(i + 1)), nextCursor: 'next-page' }
          }
        } else if (url.pathname.endsWith('/stats')) {
          body = { courseCount: 11, reviewCount: 11, userCount: 1 }
        } else if (url.pathname.endsWith('/presets')) {
          body = { items: [] }
        } else if (url.pathname.includes('/auth/')) {
          body = { isAuthenticated: false, user: null }
        }
        return route.fulfill({ json: body })
      }
      if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue()
      return route.abort()
    })
    await page.goto('/dynamic')
    await expect(page.getByText('測試選課心得 1', { exact: true })).toBeVisible()
    await expect(page.getByText('已經看到最後一則了')).toHaveCount(0)
    await page.getByRole('button', { name: '載入更多動態' }).scrollIntoViewIfNeeded()
    await expect(page.getByText('動態載入失敗，請再試一次。')).toBeVisible()
    expect(nextRequests).toBeGreaterThan(0)
    await expect(page.getByText('測試選課心得 1', { exact: true })).toHaveCount(1)
    failNext = false
    await page.getByRole('button', { name: '重新載入', exact: true }).click()
    await expect(page.getByText('測試選課心得 11', { exact: true })).toBeVisible()
    await expect(page.getByText('已經看到最後一則了')).toBeVisible()
    await page.getByRole('button', { name: '看看這顆小種子' }).click()
    await expect(page.getByText('你找到台南選最早的足跡了。', { exact: false })).toBeVisible()
    await expect(page.getByRole('button', { name: '載入更多動態' })).toHaveCount(0)
    expect(errors).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}

test('空動態不顯示彩蛋', async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname.endsWith('/getLatestReviewsPage')) return route.fulfill({ json: { items: [], nextCursor: null } })
      if (url.pathname.endsWith('/stats')) return route.fulfill({ json: { courseCount: 0, reviewCount: 0, userCount: 0 } })
      return route.fulfill({ json: { isAuthenticated: false, user: null } })
    }
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.abort()
  })
  await page.goto('/dynamic')
  await expect(page.getByText('還沒有評價，等你留下第一個選課心得。')).toBeVisible()
  await expect(page.getByRole('button', { name: '看看這顆小種子' })).toHaveCount(0)
})
