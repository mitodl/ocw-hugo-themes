import { test, expect } from "@playwright/test"
import { offlineV3FileUrl, expectLocalPackageHref } from "../util"

const VIDEO_L01 = "/resources/ocw_test_course_mit8_01f16_l01v01_360p"
const VIDEO_L26 = "/resources/ocw_test_course_mit8_01f16_l26v02_360p"

test.describe("offline-v3 video detail pages", () => {
  test("l01v01 video page loads with v3 structure", async ({ page }) => {
    await page.goto(offlineV3FileUrl(VIDEO_L01))

    expect(page.url()).toContain(
      "resources/ocw_test_course_mit8_01f16_l01v01_360p/index.html"
    )
    await expect(page.locator("body")).toContainText(
      "ocw_test_course_MIT8_01F16_L01v01_360p.mp4"
    )
  })

  test("the YouTube clip link stays available while disconnected", async ({
    page,
    context
  }) => {
    await context.setOffline(true)
    await page.goto(offlineV3FileUrl(VIDEO_L01))

    const video = page.locator(".video-page")
    const watch = video.getByRole("link", { name: "Watch on YouTube" })
    await expect(watch).toBeVisible()
    await expect(watch).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=YWyHAlAuRL0&t=13s"
    )
    await expect(video).not.toContainText("Internet required")
    await expect(video.getByRole("alert")).toHaveCount(0)
    await expect(video.locator("video:visible, iframe")).toHaveCount(0)
  })

  test("l01v01 View video page tabs are present", async ({ page }) => {
    await page.goto(offlineV3FileUrl(VIDEO_L01))

    // The transcript/related resources/optional tab toggle sections
    await expect(
      page.locator(".video-tab-toggle-section").first()
    ).toBeVisible()
  })

  test("l01v01 omits the video download when the MP4 is not bundled", async ({
    page
  }) => {
    await page.goto(offlineV3FileUrl(VIDEO_L01))

    await expect(page.locator('a[aria-label="Download video"]')).toHaveCount(0)
  })

  test("l01v01 transcript link in tab is package-local", async ({ page }) => {
    await page.goto(offlineV3FileUrl(VIDEO_L01))

    const transcriptLink = page.locator(
      'a[aria-label="Download transcript: English"]'
    )
    expect(await expectLocalPackageHref(transcriptLink)).toContain(
      "static_resources/"
    )
  })

  test("l01v01 optional tab and related resources are present", async ({
    page
  }) => {
    await page.goto(offlineV3FileUrl(VIDEO_L01))

    // Optional Tab and Related Resources tabs should exist in the DOM
    const tabs = page.locator(".video-tab-toggle-section")
    const count = await tabs.count()
    // l01v01 has transcript + related resources + optional tab = multiple tabs
    expect(count).toBeGreaterThan(1)
  })

  // ---------------------------------------------------------------------------
  // l26v02 — no captions, no transcript, no speakers — fallback path
  // ---------------------------------------------------------------------------

  test("l26v02 video page loads", async ({ page }) => {
    await page.goto(offlineV3FileUrl(VIDEO_L26))

    expect(page.url()).toContain(
      "resources/ocw_test_course_mit8_01f16_l26v02_360p/index.html"
    )
    await expect(page.locator("body")).toContainText(
      "ocw_test_course_MIT8_01F16_L26v02_360p.mp4"
    )
  })

  test("l26v02 links to the full video when no clip start is set", async ({
    page
  }) => {
    await page.goto(offlineV3FileUrl(VIDEO_L26))

    await expect(
      page.getByRole("link", { name: "Watch on YouTube" })
    ).toHaveAttribute("href", "https://www.youtube.com/watch?v=0aV4-ZpKzaM")
  })

  test("video detail pages use v3 offline bundle", async ({ page }) => {
    await page.goto(offlineV3FileUrl(VIDEO_L01))

    await expect(page.locator('script[src*="course_offline_v3"]')).toHaveCount(
      1
    )
  })
})
