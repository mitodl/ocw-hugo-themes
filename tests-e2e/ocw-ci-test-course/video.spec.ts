import { test, expect } from "../util/fixtures"
import { CoursePage } from "../util"
import { VideoElement } from "../util/VideoElement"
import * as path from "node:path"

const CAPTIONS_FILENAME = "917263bef37857bd94ef67692405bcc9_erlp_sbca1s.vtt"

test("a video without clip times links to the full video", async ({
  page,
  siteAlias
}) => {
  const course = new CoursePage(page, siteAlias)
  await course.goto("resources/ocw_test_course_mit8_01f16_l01v02_360p")
  if (siteAlias === "course-offline") {
    await expect(new VideoElement(page).watchOnYouTubeLink()).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=dExVYLm8iF8"
    )
    return
  }
  const src = await page.locator("iframe.vjs-tech").getAttribute("src")
  const params = new URL(src ?? "").searchParams

  expect(params.has("start")).toBe(false)
  expect(params.has("end")).toBe(false)
})

test("a clipped video keeps its timestamps and its transcript", async ({
  page,
  siteAlias
}) => {
  // Learn serves captions without CORS headers, so serve from fixture
  await page.route(`**/${CAPTIONS_FILENAME}`, route =>
    route.fulfill({
      path:        path.join(__dirname, "test-data", CAPTIONS_FILENAME),
      contentType: "text/vtt",
      headers:     { "access-control-allow-origin": "*" }
    })
  )
  const course = new CoursePage(page, siteAlias)
  await course.goto("resources/ocw_test_course_mit8_01f16_l01v01_360p")
  const videoElement = new VideoElement(page)
  if (siteAlias === "course-offline") {
    await expect(videoElement.watchOnYouTubeLink()).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=YWyHAlAuRL0&t=13s"
    )
  } else {
    const src = await page.locator("iframe.vjs-tech").getAttribute("src")
    const params = new URL(src ?? "").searchParams
    expect(params.get("start")).toBe("13")
    expect(params.get("end")).toBe("50")
  }

  // Open the transcript tab and reselect its only language option.
  await videoElement.tab({ name: /Transcript/i, exact: false }).click()
  await page.waitForSelector(".video-tab.container.transcript.show", {
    state: "attached"
  })
  await page.locator(".transcript-lang-dropdown-btn").click()
  await page.locator(".transcript-lang-option").first().click()

  const transcriptLine = page.locator('.transcript-line[data-begin="12.06"]')
  await expect(transcriptLine).toContainText(
    "so here's our runner, and here's our road"
  )
})
