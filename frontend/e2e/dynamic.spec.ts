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
  test(`動態接續、重試與底部結尾（${width}px）`, async ({ page }) => {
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
    await expect(page.getByText('滑完了', { exact: false })).toHaveCount(0)
    await page.getByRole('button', { name: '載入更多動態' }).scrollIntoViewIfNeeded()
    await expect(page.getByText('動態載入失敗，請再試一次。')).toBeVisible()
    expect(nextRequests).toBeGreaterThan(0)
    await expect(page.getByText('測試選課心得 1', { exact: true })).toHaveCount(1)
    failNext = false
    await page.getByRole('button', { name: '重新載入', exact: true }).click()
    await expect(page.getByText('測試選課心得 11', { exact: true })).toBeVisible()
    await expect(page.getByText('滑完了，換你寫一則？', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '載入更多動態' })).toHaveCount(0)
    expect(errors).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}

test('空動態不顯示底部結尾', async ({ page }) => {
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
  await expect(page.getByText('滑完了', { exact: false })).toHaveCount(0)
})

test('載入五頁後切換反應與回到分頁不重抓動態', async ({ page }) => {
  let pageRequests = 0
  let toggles = 0
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (!url.pathname.startsWith('/api/')) {
      return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.abort()
    }
    if (url.pathname.includes('/auth/')) {
      return route.fulfill({ json: { authenticated: true, session_scope: 'test', user: { id: 1, name: '測試同學' } } })
    }
    if (url.pathname.endsWith('/getLatestReviewsPage')) {
      pageRequests++
      const index = Number(url.searchParams.get('cursor'))
      const items = Array.from({ length: 5 }, (_, i) => makeReview(index * 5 + i + 1))
      if (index === 4) items[4].reactions.counts = { like: 1 }
      return route.fulfill({ json: { items, nextCursor: index < 4 ? String(index + 1) : null } })
    }
    if (url.pathname.endsWith('/25/reactions/toggle')) {
      const added = ++toggles === 1
      return route.fulfill({ json: {
        reviewId: 25, key: 'like', action: added ? 'added' : 'removed', counts: { like: added ? 2 : 1 },
      } })
    }
    if (url.pathname.endsWith('/stats')) {
      return route.fulfill({ json: { courseCount: 25, reviewCount: 25, userCount: 1 } })
    }
    return route.fulfill({ json: { items: [] } })
  })
  await page.goto('/dynamic')
  await expect(page.getByRole('link', { name: '測試同學' })).toBeVisible()
  for (let i = 1; i < 5; i++) {
    await page.getByText(`測試選課心得 ${i * 5}`, { exact: true }).evaluate(element => element.scrollIntoView())
    await expect(page.getByText(`測試選課心得 ${i * 5 + 1}`, { exact: true })).toBeVisible()
  }
  const loadedRequests = pageRequests
  await page.getByRole('button', { name: /^like\s*1$/ }).click()
  await expect(page.getByRole('button', { name: /^like\s*2$/ })).toBeVisible()
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    Reflect.deleteProperty(document, 'visibilityState')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.getByRole('button', { name: /^like\s*2$/ }).click()
  await expect(page.getByRole('button', { name: /^like\s*1$/ })).toBeVisible()
  expect(toggles).toBe(2)
  expect(pageRequests).toBe(loadedRequests)
})

test('訪客展開留言時顯示登入提示並可開啟登入視窗', async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (!url.pathname.startsWith('/api/')) {
      return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.abort()
    }
    if (url.pathname.endsWith('/getLatestReviewsPage')) return route.fulfill({ json: { items: [makeReview(1)], nextCursor: null } })
    if (url.pathname.endsWith('/1/comments')) return route.fulfill({ json: [] })
    if (url.pathname.endsWith('/stats')) return route.fulfill({ json: { courseCount: 1, reviewCount: 1, userCount: 1 } })
    if (url.pathname.includes('/auth/')) return route.fulfill({ json: { authenticated: false } })
    return route.fulfill({ json: { items: [] } })
  })
  await page.goto('/dynamic')
  await expect(page.getByText('測試選課心得 1', { exact: true })).toBeVisible()
  await page.locator('button', { hasText: '0' }).first().click()
  await expect(page.getByText('目前還沒有留言。')).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await page.getByRole('button', { name: '登入後就能留言' }).click()
  await expect(page.getByRole('dialog', { name: '請先登入或註冊' })).toBeVisible()
})
