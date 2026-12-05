import type { BrowserContext } from '@playwright/test'

const disabledAssetHosts = ['fonts.googleapis.com', 'fonts.gstatic.com', 'www.googletagmanager.com']

export const guardLocalNetwork = async (
  context: BrowserContext,
  allowedOrigins: string[],
  violations: string[],
): Promise<void> => {
  await context.route(/^https?:\/\//, async route => {
    const url = new URL(route.request().url())
    if (!allowedOrigins.includes(url.origin)) {
      if (!disabledAssetHosts.includes(url.hostname)) violations.push(url.origin)
      await route.abort()
      return
    }

    // 瀏覽器不會再次攔截重新導向目的地，因此先取得單次回應並拒絕導向。
    const response = await route.fetch({ maxRedirects: 0 })
    if (response.status() >= 300 && response.status() < 400 && response.headers().location) {
      violations.push(`${url.origin}${url.pathname}：非預期重新導向`)
      await route.abort()
      return
    }
    await route.fulfill({ response })
  })
}
