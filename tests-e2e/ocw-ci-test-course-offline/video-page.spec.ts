import { test, expect } from "@playwright/test"
import { offlineV2FileUrl, expectLocalPackageHref } from "../util/offline-build"

/**
 * file://-only: these assert that relative-path resolution actually works
 * with no server involved, which the HTTP-served siteAlias-unified specs
 * cannot verify. No online counterpart - intentionally not unified.
 */

test("Downloaded video keeps its YouTube link while disconnected", async ({
  page,
  context
}) => {
  await context.setOffline(true)
  await page.goto(
    offlineV2FileUrl("/resources/ocw_test_course_mit8_01f16_l01v01_360p")
  )
  const video = page.locator(".video-page")
  const watch = video.getByRole("link", { name: "Watch on YouTube" })
  await expect(watch).toBeVisible()
  await expect(watch).toHaveAttribute(
    "href",
    "https://www.youtube.com/watch?v=YWyHAlAuRL0&t=13s"
  )
  await expect(video).not.toContainText("Internet required")
  await expect(video.getByRole("alert")).toHaveCount(0)
})

test("Fallback iframe container is absent on offline video page", async ({
  page
}) => {
  await page.goto(
    offlineV2FileUrl("/resources/ocw_test_course_mit8_01f16_l01v01_360p")
  )
  const fallbackContainer = page.locator(".video-fallback-container")
  await expect(fallbackContainer).toHaveCount(0)
})

test("Transcript link is local", async ({ page }) => {
  await page.goto(
    offlineV2FileUrl("/resources/ocw_test_course_mit8_01f16_l01v02_360p_mp4")
  )
  const transcriptLink = page.locator(
    "a[href*='transcript'], a[href*='captions']"
  )
  await expect(transcriptLink.first()).toBeAttached()
  await expectLocalPackageHref(transcriptLink.first())
})
