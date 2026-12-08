import { readFile } from "node:fs/promises"
import { test, expect } from "@playwright/test"
import { offlineV2FileUrl, expectLocalPackageHref } from "../util/offline-build"

/**
 * file://-only: these assert that relative-path resolution actually works
 * with no server involved, which the HTTP-served siteAlias-unified specs
 * cannot verify. No online counterpart - intentionally not unified.
 */

test("Resource card title links are local", async ({ page }) => {
  await page.goto(offlineV2FileUrl("/lists/a-resource-list"))
  // v2 offline resource list uses .resource-list-title for the title link
  const titleLinks = page.locator(
    ".resource-list-title, .resource-card a[href]"
  )
  const count = await titleLinks.count()
  expect(count).toBeGreaterThan(0)
  for (let i = 0; i < Math.min(count, 5); i++) {
    await expectLocalPackageHref(titleLinks.nth(i))
  }
})

test("Resource card links contain resources/ in href", async ({ page }) => {
  await page.goto(offlineV2FileUrl("/lists/a-resource-list"))
  const resourceLinks = page.locator("a[href*='resources/']")
  const count = await resourceLinks.count()
  expect(count).toBeGreaterThan(0)
})

test("Image resource card link is present and local", async ({ page }) => {
  await page.goto(offlineV2FileUrl("/lists/a-resource-list"))
  // v2 offline resource list uses .resource-list-title for the title link
  const pngCard = page.locator(
    ".resource-list-title[href*='file_png'], .resource-card a[href*='file_png']"
  )
  expect(await pngCard.count()).toBeGreaterThan(0)
  await expectLocalPackageHref(pngCard.first())
})

test("Browse Resources downloads the packaged PDF from its thumbnail", async ({
  page,
  browserName
}) => {
  await page.context().setOffline(true)
  await page.goto(offlineV2FileUrl("/download"))
  await page.getByRole("link", { name: "Lecture Notes", exact: true }).click()
  const row = page.locator(".resource-item", {
    has: page.getByRole("link", { name: "file.pdf", exact: true })
  })
  const thumbnail = row.locator("a.resource-thumbnail[download]")

  // Alt-click saves a local PDF in Chrome, which otherwise opens its viewer.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    thumbnail.click({ modifiers: browserName === "chromium" ? ["Alt"] : [] })
  ])
  const bytes = await readFile(await download.path())
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-")
})
