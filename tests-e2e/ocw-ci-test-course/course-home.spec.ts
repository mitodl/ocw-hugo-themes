import { test, expect } from "../util/fixtures"
import { CoursePage } from "../util"

test("Collapsed description is inline and the button appears next to the text", async ({
  page,
  siteAlias
}) => {
  const course = new CoursePage(page, siteAlias)
  await course.goto("/")

  const description = await page.locator(
    "#collapsed-description p:last-of-type"
  )

  await expect(description).toHaveCSS("display", "inline")
})

test("Course description keeps its resource links", async ({
  page,
  siteAlias
}) => {
  const course = new CoursePage(page, siteAlias)
  await course.goto("/")

  for (const url of [
    "https://github.mit.edu/ocw-content-rc/ocw-ci-test-course",
    "https://ocw-studio-rc.odl.mit.edu/sites/ocw-ci-test-course"
  ]) {
    await expect(
      page.locator("#expanded-description a", { hasText: url })
    ).toHaveAttribute("href", url)
  }
})
