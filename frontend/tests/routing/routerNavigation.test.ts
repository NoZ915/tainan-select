import assert from 'node:assert/strict'
import test from 'node:test'
import { createBrowserRouter } from 'react-router-dom'

const SITE_ORIGIN = 'https://tainan-select.example'

const createFakeWindow = () => {
  const location = new URL(`${SITE_ORIGIN}/`)
  const assignedUrls: string[] = []
  let state: unknown = null

  const updateHistory = (nextState: unknown, url: string | URL | null | undefined): void => {
    const nextUrl = new URL(String(url), location)
    // 與瀏覽器相同：pushState／replaceState 不能變更 origin
    if (nextUrl.origin !== location.origin) {
      throw new DOMException('跨來源的 history 變更', 'SecurityError')
    }
    location.href = nextUrl.href
    state = nextState
  }

  const fakeWindow = {
    location: Object.assign(location, {
      assign: (url: string) => { assignedUrls.push(String(url)) },
      replace: (url: string) => { assignedUrls.push(String(url)) },
    }),
    history: {
      get state() { return state },
      pushState: updateHistory,
      replaceState: updateHistory,
      go: () => {},
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  }

  return { fakeWindow: fakeWindow as unknown as Window, location, assignedUrls }
}

test('站內導向遇到雙斜線或反斜線路徑時拒絕離開本站', async () => {
  for (const redirectPath of ['//evil.example/path', '/\\evil.example/path', '\\\\evil.example/path']) {
    const { fakeWindow, location, assignedUrls } = createFakeWindow()
    const router = createBrowserRouter([{ path: '*', element: null }], {
      window: fakeWindow,
      hydrationData: { loaderData: {} },
    })

    await assert.rejects(router.navigate(redirectPath), /External navigation is not allowed/, redirectPath)

    assert.deepEqual(assignedUrls, [], redirectPath)
    assert.equal(location.origin, SITE_ORIGIN, redirectPath)
    router.dispose()
  }
})
