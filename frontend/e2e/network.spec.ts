import { createServer } from 'node:http'
import { expect, test } from '@playwright/test'
import { guardLocalNetwork } from './network'

let targetHits = 0
let localOrigin: string
const server = createServer((request, response) => {
  const pathname = request.url?.split('?')[0]
  if (pathname === '/redirect' || pathname === '/oauth') {
    response.writeHead(302, {
      Location: '/target',
      'Set-Cookie': 'oauth_state_test=test; HttpOnly; SameSite=Lax; Path=/oauth',
    })
  } else {
    if (pathname === '/target') targetHits++
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  }
  response.end('<button onclick="location.href=\'/oauth?owner=test\'">登入</button>')
})

test.beforeAll(async () => {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('無法取得本機測試埠')
  localOrigin = `http://127.0.0.1:${address.port}`
})

test.afterAll(async () => {
  server.closeAllConnections()
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
})

test.beforeEach(() => { targetHits = 0 })

test('允許設定的本機來源，並阻擋其他來源', async ({ page, context }) => {
  const violations: string[] = []
  await guardLocalNetwork(context, [localOrigin], violations)
  expect((await page.goto(localOrigin))?.status()).toBe(200)
  await expect(page.goto('http://nutnselect.com/')).rejects.toThrow()
  expect(violations).toEqual(['http://nutnselect.com'])
})

test('本機回應重新導向時，不傳送目的地請求', async ({ page, context }) => {
  const violations: string[] = []
  await guardLocalNetwork(context, [localOrigin], violations)
  await expect(page.goto(`${localOrigin}/redirect`)).rejects.toThrow()
  expect(targetHits).toBe(0)
  expect(violations).toEqual([`${localOrigin}/redirect：非預期重新導向`])
})

test('登入入口可讀取導向回應與 cookie，且不跟隨目的地', async ({ page, context }) => {
  const violations: string[] = []
  await guardLocalNetwork(context, [localOrigin], violations)
  await page.route(`${localOrigin}/oauth?*`, route => route.abort())
  await page.goto(localOrigin)
  const startRequest = page.waitForRequest(request => new URL(request.url()).pathname === '/oauth')
  await page.getByRole('button', { name: '登入', exact: true }).click()
  const response = await context.request.get((await startRequest).url(), { maxRedirects: 0 })
  expect(response.status()).toBe(302)
  expect(response.headers().location).toBe('/target')
  expect(targetHits).toBe(0)
  expect(violations).toEqual([])
  const cookies = await context.cookies(`${localOrigin}/oauth`)
  expect(cookies.find(cookie => cookie.name === 'oauth_state_test')?.httpOnly).toBe(true)
})
