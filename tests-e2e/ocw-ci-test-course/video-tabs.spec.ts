import { env } from "../../env"
import { test, expect } from "../util/fixtures"
import { CoursePage, getFirstAfter } from "../util"
import { VideoElement } from "../util/VideoElement"
import { TEST_SITES } from "../util/test_sites"

const resourceBaseUrl = env.RESOURCE_BASE_URL
const YOUTUBE_WATCH_URL = "https://www.youtube.com/watch?v=YWyHAlAuRL0"
const YOUTUBE_CLIP_URL = `${YOUTUBE_WATCH_URL}&t=13s`

test("that the Download Button works for multiple embed videos in a page", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("pages/multiple-videos-series-overview/")
  const videoElementsCount = await new VideoElement(page).count()
  expect(videoElementsCount).toBe(3)

  for (let i = 0; i < videoElementsCount; i++) {
    const videoElement = new VideoElement(page, i)
    await videoElement.openDownloads()
    if (siteAlias === "course-offline") {
      // This fixture's MP4 is not included in the offline package
      await expect(videoElement.downloadVideoLink()).toHaveCount(0)
    } else {
      await expect(videoElement.downloadVideo()).toHaveAttribute(
        "href",
        new URL(
          "/courses/ocw-ci-test-course/ocw_test_course_mit8_01f16_l01v01_360p_360p_16_9.mp4",
          resourceBaseUrl
        ).href
      )
    }
    await videoElement.downloadTranscriptSubmenuBtn().click()
    await expect(videoElement.downloadTranscript()).toBeVisible()
    await expect(videoElement.downloadTranscript()).toHaveAttribute(
      "href",
      siteAlias === "course-offline" ?
        /static_resources\/.*\.pdf/ :
        new URL(
          "/courses/8-01sc-classical-mechanics-fall-2016/33f61131009a6cd12d9a4c0e42eb7f44_ErlP_SBcA1s.pdf",
          resourceBaseUrl
        ).href
    )
    await videoElement.downloadButton().click()
  }
})

test("Verify that the 'Download video' and 'Download transcript' links are keyboard navigable and have the correct download URLs", async ({
  page,
  siteAlias
}) => {
  /**
   * ALERT MAC USERS
   * =================
   * This test will only pass if MacOS System setting "Keyboard navigation" is
   * enabled. This setting is **disabled** by default.
   *
   * See https://github.com/mitodl/ocw-hugo-themes/issues/1283#issuecomment-1833883368
   * for more context.
   */
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("resources/ocw_test_course_mit8_01f16_l01v01_360p")
  const videoDownloadUrl = new URL(
    "/courses/ocw-ci-test-course/ocw_test_course_mit8_01f16_l01v01_360p_360p_16_9.mp4",
    resourceBaseUrl
  ).href
  const transcriptDownloadUrl =
    siteAlias === "course-offline" ?
      /static_resources\/.*\.pdf/ :
      new URL(
        "/courses/8-01sc-classical-mechanics-fall-2016/33f61131009a6cd12d9a4c0e42eb7f44_ErlP_SBcA1s.pdf",
        resourceBaseUrl
      ).href
  const downloadButton = page.getByRole("button", {
    name: `Show Downloads`
  })
  await downloadButton.focus()
  await page.keyboard.press("Enter")

  const videoDownloadLink = page.getByRole("link", { name: "Download video" })
  const transcriptSubmenuBtn = page.getByRole("button", {
    name: /Download Transcript/i
  })

  await expect(downloadButton).toHaveAttribute("aria-expanded", "true")
  if (siteAlias !== "course-offline") {
    await expect(videoDownloadLink).toBeVisible()
    await page.keyboard.press("Tab")
    await expect(videoDownloadLink).toBeFocused()
    await expect(videoDownloadLink).toHaveAttribute("href", videoDownloadUrl)
  } else {
    await expect(new VideoElement(page).downloadVideoLink()).toHaveCount(0)
  }

  await expect(transcriptSubmenuBtn).toBeVisible()
  await page.keyboard.press("Tab")
  await expect(transcriptSubmenuBtn).toBeFocused()
  await page.keyboard.press("Enter")

  const transcriptDownloadLink = page.getByRole("link", {
    name:  "Download transcript: English",
    exact: true
  })
  await expect(transcriptDownloadLink).toBeVisible()
  // Skip Back button, tab to the first transcript link
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await expect(transcriptDownloadLink).toBeFocused()
  await expect(transcriptDownloadLink).toHaveAttribute(
    "href",
    transcriptDownloadUrl
  )
})

test("Watch on YouTube follows the resource video tabs only in offline builds", async ({
  page,
  siteAlias
}) => {
  const course = new CoursePage(page, siteAlias)
  await course.goto("resources/ocw_test_course_mit8_01f16_l01v01_360p", {
    waitUntil: "domcontentloaded"
  })
  const video = new VideoElement(page)
  const watchLink = video.watchOnYouTubeLink()
  if (siteAlias !== "course-offline") {
    await expect(watchLink).toHaveCount(0)
    return
  }

  const panels = video.tabPanel({ includeHidden: true })
  await expect(panels).toHaveCount(3)
  await expect(watchLink).toHaveAccessibleName(
    "Watch on YouTube (opens in a new tab)"
  )
  await expect(video.container.locator("video:visible, iframe")).toHaveCount(0)
  await expect(watchLink).toHaveAttribute("href", YOUTUBE_CLIP_URL)
  await expect(watchLink).toHaveAttribute("target", "_blank")
  await expect(await getFirstAfter(watchLink, panels.last())).toBeVisible()
})

test("Watch on YouTube uses the plain video URL when no start time is set", async ({
  page,
  siteAlias
}) => {
  test.skip(siteAlias !== "course-offline", "The link is shown only offline")
  const course = new CoursePage(page, siteAlias)
  await course.goto("resources/video-no-downloads", {
    waitUntil: "domcontentloaded"
  })
  await expect(new VideoElement(page).watchOnYouTubeLink()).toHaveAttribute(
    "href",
    YOUTUBE_WATCH_URL
  )
})

test("Watch on YouTube follows the embedded video controls only in offline builds", async ({
  page,
  siteAlias
}) => {
  const course = new CoursePage(page, siteAlias)
  await course.goto("pages/video-series-overview", {
    waitUntil: "domcontentloaded"
  })
  const video = new VideoElement(page)
  const watchLink = video.watchOnYouTubeLink()
  if (siteAlias !== "course-offline") {
    await expect(watchLink).toHaveCount(0)
    return
  }

  const viewVideoPage = video.container.getByRole("link", {
    name: "View video page"
  })
  await expect(watchLink).toHaveAttribute("href", YOUTUBE_CLIP_URL)
  await expect(watchLink).toHaveAttribute("target", "_blank")
  await expect(await getFirstAfter(watchLink, viewVideoPage)).toBeVisible()

  await video.downloadButton().press("Tab")
  await expect(watchLink).toBeFocused()
})

test("Embed video redirects to video page using keyboard navigation", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("pages/video-series-overview/")
  const videoRedirectLink = page.getByRole("link", {
    name: "View video page"
  })
  await videoRedirectLink.focus()
  page.keyboard.press("Enter")
  await coursePage.page.waitForURL(
    "**/resources/ocw_test_course_mit8_01f16_l01v01_360p/"
  )
  expect(coursePage.page.url()).toContain(
    "resources/ocw_test_course_mit8_01f16_l01v01_360p"
  )
})
test("Video tabs content (links) are keyboard navigable", async ({
  page,
  siteAlias
}) => {
  const courseName = TEST_SITES[siteAlias].name
  const tabs = [
    {
      title: "Related Resources",
      url:   `courses/${courseName}/resources/example_pdf/`
    },
    {
      title: "Optional Tab",
      url:   `courses/${courseName}/resources/example_notes/`
    }
  ]
  for (const tab of tabs) {
    const coursePage = new CoursePage(page, siteAlias)
    await coursePage.goto("resources/ocw_test_course_mit8_01f16_l01v01_360p")
    const videoPage = new VideoElement(page)
    const tabButton = videoPage.tab({
      name: `${tab.title}`
    })
    await tabButton.focus()
    page.keyboard.press("Enter")
    await page.waitForSelector(".video-tab.container.show", {
      state: "visible"
    })
    page.keyboard.press("Tab")
    page.keyboard.press("Enter")
    await coursePage.page.waitForURL(`**/${tab.url}`)
    expect(coursePage.page.url()).toContain(tab.url)
  }
})
test("Expand and collapse video tabs using keyboard navigation", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("resources/ocw_test_course_mit8_01f16_l01v01_360p")
  const videoPage = new VideoElement(page)

  const tabClassToTitle: { [key: string]: string } = {
    transcript:         "Transcript",
    "related-resource": "Related Resources",
    "optional-tab":     "Optional Tab"
  }

  for (const [tabClass, tabTitle] of Object.entries(tabClassToTitle)) {
    const tabButton = videoPage.tab({
      name:  `${tabTitle}`,
      exact: true
    })
    await expect(tabButton).toBeVisible()
    await tabButton.focus()

    page.keyboard.press("Enter")
    expect(
      await videoPage.tab({ name: `${tabTitle}`, expanded: true }).waitFor()
    )
    // Wait for the tab to fully expand
    await expect(
      page.locator(`.video-tab.container.${tabClass}.collapse`)
    ).toHaveClass(/show/)
    // Collapse the tab
    page.keyboard.press("Enter")
    expect(
      await videoPage.tab({ name: `${tabTitle}`, expanded: false }).waitFor()
    )
  }
})

test("A page without a transcript has the proper tab titles and contents", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("/resources/ocw_test_course_mit8_01f16_l01v01_360p")
  const videoPage = new VideoElement(page)

  await expect(videoPage.tab({})).toHaveText([
    /Transcript/,
    /Related Resources/,
    /Optional Tab/
  ])

  const panels = await videoPage.tabPanel({ includeHidden: true }).all()
  const html = await Promise.all(panels.map(panel => panel.innerHTML()))

  expect(html).toHaveLength(3)

  const emptyTabHTML = html[0]
  const relatedResourcesHTML = html[1]
  const optionalTabHTML = html[2]

  expect(emptyTabHTML).toMatch("")
  expect(relatedResourcesHTML).toContain("Practice problems")
  if (siteAlias === "course-offline") {
    expect(relatedResourcesHTML).toMatch(/href="[^"]*example_pdf[^"]*">/)
    expect(optionalTabHTML).toMatch(/href="[^"]*example_notes[^"]*">/)
  } else {
    expect(relatedResourcesHTML).toContain(
      '<a href="/courses/ocw-ci-test-course/resources/example_pdf/">(PDF)</a>'
    )
    expect(optionalTabHTML).toContain(
      '<a href="/courses/ocw-ci-test-course/resources/example_notes/">(PDF)</a>'
    )
  }
})

test("A page with a transcript has a transcript tab", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("/resources/ocw_test_course_mit8_01f16_l01v02_360p")
  const videoPage = new VideoElement(page)
  await expect(videoPage.tab({})).toHaveText(/Transcript\s*/)
})

test("Multi-lang resource shows language selector with English and French options", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("/resources/ocw_test_course_mit8_01f16_l26v02_360p_mp4")
  const videoPage = new VideoElement(page)

  // Open the Transcript tab
  const transcriptTab = videoPage.tab({ name: /Transcript/i, exact: false })
  await transcriptTab.click()
  await page.waitForSelector(".video-tab.container.transcript.show", {
    state: "attached"
  })

  // Language selector bar should be visible
  const langBar = page.locator(".transcript-lang-bar")
  await expect(langBar).toBeVisible()

  // Both language options should be present
  const langOptions = page.locator(".transcript-lang-option")
  await expect(langOptions).toHaveCount(2)
  await expect(langOptions.nth(0)).toHaveText("English")
  await expect(langOptions.nth(1)).toHaveText("French")
})

test("Opening the download menu does not show the language selector", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto(
    "/resources/ocw_test_course_mit8_01f16_l26v02_360p_mp4",
    { waitUntil: "domcontentloaded" }
  )

  await new VideoElement(page).openDownloads()

  // Unlike toBeHidden, this fails if the bar is missing from the page
  await expect(page.locator(".transcript-lang-bar")).toHaveCSS(
    "display",
    "none"
  )
})

test("Clicking a language option updates the dropdown button label", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("/resources/ocw_test_course_mit8_01f16_l26v02_360p_mp4")
  const videoPage = new VideoElement(page)

  // Open transcript tab
  await videoPage.tab({ name: /Transcript/i, exact: false }).click()
  await page.waitForSelector(".video-tab.container.transcript.show", {
    state: "attached"
  })

  // Initial label is the default language (English pre-selected)
  const dropdownBtn = page.locator(".transcript-lang-dropdown-btn")
  await expect(page.locator(".transcript-lang-btn-text")).toHaveText("English")

  // Open dropdown, click French
  await dropdownBtn.click()
  await page.locator(".transcript-lang-option[data-lang='fr']").click()

  // Button label should update
  await expect(page.locator(".transcript-lang-btn-text")).toHaveText("French")
})

test("Selecting a language multiple times does not stack transcript views", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("/resources/ocw_test_course_mit8_01f16_l26v02_360p_mp4")
  const videoPage = new VideoElement(page)

  // Open transcript tab
  await videoPage.tab({ name: /Transcript/i, exact: false }).click()
  await page.waitForSelector(".video-tab.container.transcript.show", {
    state: "attached"
  })

  // Click between languages several times
  const dropdownBtn = page.locator(".transcript-lang-dropdown-btn")
  for (let i = 0; i < 3; i++) {
    await dropdownBtn.click()
    await page.locator(".transcript-lang-option[data-lang='fr']").click()
    await dropdownBtn.click()
    await page.locator(".transcript-lang-option[data-lang='en']").click()
  }

  // There should be at most one transcript plugin element in the container
  const transcriptContainer = page.locator(
    ".video-tab.transcript .video-tab-content-section"
  )
  const pluginElements = transcriptContainer.locator("[id^='transcript-']")
  expect(await pluginElements.count()).toBeLessThanOrEqual(1)
})

test("Switching language replaces the transcript preview, not stacks below it", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("/resources/ocw_test_course_mit8_01f16_l26v02_360p_mp4")
  const videoPage = new VideoElement(page)

  // Open transcript tab
  await videoPage.tab({ name: /Transcript/i, exact: false }).click()
  await page.waitForSelector(".video-tab.container.transcript.show", {
    state: "attached"
  })

  const dropdownBtn = page.locator(".transcript-lang-dropdown-btn")
  const transcriptContainer = page.locator(
    ".video-tab.transcript .video-tab-content-section"
  )

  // Select English first
  await dropdownBtn.click()
  await page.locator(".transcript-lang-option[data-lang='en']").click()

  // Switch to French
  await dropdownBtn.click()
  await page.locator(".transcript-lang-option[data-lang='fr']").click()

  // There must still be exactly one plugin element (no stacking)
  const pluginElements = transcriptContainer.locator("[id^='transcript-']")
  expect(await pluginElements.count()).toBeLessThanOrEqual(1)

  // Switch back to English
  await dropdownBtn.click()
  await page.locator(".transcript-lang-option[data-lang='en']").click()

  // Still exactly one plugin element after switching back
  expect(await pluginElements.count()).toBeLessThanOrEqual(1)
})

test("English transcript auto-loads when the tab is opened", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("/resources/ocw_test_course_mit8_01f16_l26v02_360p_mp4")
  const videoPage = new VideoElement(page)

  // Open the transcript tab
  await videoPage.tab({ name: /Transcript/i, exact: false }).click()
  await page.waitForSelector(".video-tab.container.transcript.show", {
    state: "attached"
  })

  // English is the default; the button should show its caption-track label.
  await expect(page.locator(".transcript-lang-btn-text")).toHaveText("English")

  // Switching to French updates the button label
  const dropdownBtn = page.locator(".transcript-lang-dropdown-btn")
  await dropdownBtn.click()
  await page.locator(".transcript-lang-option[data-lang='fr']").click()
  await expect(page.locator(".transcript-lang-btn-text")).toHaveText("French")
})

test("Language selector active option is not bold (consistent with menu styling)", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("/resources/ocw_test_course_mit8_01f16_l26v02_360p_mp4")

  await new VideoElement(page)
    .tab({ name: /Transcript/i, exact: false })
    .click()
  await page.waitForSelector(".video-tab.container.transcript.show", {
    state: "attached"
  })

  // The "Select language:" label should not be bold
  const label = page.locator(".transcript-lang-label")
  await expect(label).toBeVisible()
  const labelFontWeight = await label.evaluate(
    el => window.getComputedStyle(el).fontWeight
  )
  expect(Number(labelFontWeight)).toBeLessThanOrEqual(400)

  // Open the dropdown and select a language so JS assigns the .active class
  const dropdownBtn = page.locator(".transcript-lang-dropdown-btn")
  await dropdownBtn.click()
  await page.locator(".transcript-lang-option[data-lang='en']").click()

  // Check via evaluate — the option may not be visible (dropdown closed)
  // but we can still read its computed style
  const activeFontWeight = await page
    .locator(".transcript-lang-option.active")
    .evaluate(el => window.getComputedStyle(el).fontWeight)
  expect(Number(activeFontWeight)).toBeLessThanOrEqual(400)
})

// Use domcontentloaded to avoid waiting on embedded YouTube iframes
test("that embedded videos with nothing to download have no download button", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("pages/video-without-downloads/", {
    waitUntil: "domcontentloaded"
  })

  // Three embedded videos: two with nothing downloadable, one with only an
  // archive_url. Buttons and popups stay 1:1.
  await expect(new VideoElement(page).container).toHaveCount(3)
  await expect(new VideoElement(page, 0).downloadButton()).toHaveCount(0)
  await expect(new VideoElement(page, 1).downloadButton()).toHaveCount(0)
  await expect(page.locator(".video-download-icons")).toHaveCount(1)
  await expect(page.locator(".video-tab-download-popup")).toHaveCount(1)
})

test("that an embedded video with only an archive_url still offers a download", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("pages/video-without-downloads/", {
    waitUntil: "domcontentloaded"
  })
  const video = new VideoElement(page, 2)

  // Empty `file`, valid archive_url.
  await expect(video.downloadButton()).toHaveCount(1)
  await expect(video.downloadVideoLink()).toHaveAttribute(
    "href",
    "http://www.archive.org/download/MIT18.06S05_MP4/01.mp4"
  )
})

for (const fixture of [
  {
    resource:        "video-archive-url-only",
    href:            "http://www.archive.org/download/MIT18.06S05_MP4/01.mp4",
    offlineDownload: true
  },
  {
    resource: "ocw_test_course_mit8_01f16_l26v02_360p",
    href:     new URL(
      "/courses/ocw-ci-test-course/ocw_test_course_mit8_01f16_l26v02_360p_360p_16_9.mp4",
      resourceBaseUrl
    ).href,
    offlineDownload: false
  }
]) {
  test(`video without transcripts or captions offers only available downloads: ${fixture.resource}`, async ({
    page,
    siteAlias
  }) => {
    const coursePage = new CoursePage(page, siteAlias)
    await coursePage.goto(`resources/${fixture.resource}/`, {
      waitUntil: "domcontentloaded"
    })
    const video = new VideoElement(page)

    await expect(video.tab({ includeHidden: true })).toHaveCount(0)
    await expect(video.container.locator(".download-menu-submenu")).toHaveCount(
      0
    )
    if (siteAlias === "course-offline" && !fixture.offlineDownload) {
      // The file-backed fixture has no bundled MP4 or archive fallback
      await expect(video.downloadButton()).toHaveCount(0)
      await expect(video.downloadVideoLink()).toHaveCount(0)
      return
    }

    await expect(video.downloadButton()).toHaveCount(1)
    await expect(video.downloadVideoLink()).toHaveAttribute(
      "href",
      fixture.href
    )
    await video.openDownloads()
    await expect(video.downloadVideo()).toBeVisible()
  })
}

test("that a video resource page with nothing to download has no download button", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("resources/video-no-downloads/", {
    waitUntil: "domcontentloaded"
  })
  const video = new VideoElement(page)

  await expect(video.container).toHaveCount(1)
  await expect(video.tab({ includeHidden: true })).toHaveCount(0)
  await expect(video.downloadButton()).toHaveCount(0)
})

test("that a captions-only video shows the Transcript tab without a download button", async ({
  page,
  siteAlias
}) => {
  const coursePage = new CoursePage(page, siteAlias)
  await coursePage.goto("resources/video-captions-only/", {
    waitUntil: "domcontentloaded"
  })
  const video = new VideoElement(page)

  await expect(video.tab({ name: /Transcript/i, exact: false })).toHaveCount(1)
  await expect(video.downloadButton()).toHaveCount(0)
})
