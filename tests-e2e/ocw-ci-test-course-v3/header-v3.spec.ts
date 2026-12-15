import type { Page } from "@playwright/test"
import { test, expect } from "../util/fixtures"
import { CoursePage } from "../util"
import { SUPPORT_PAGE_FLAG } from "../../course-v3/assets/js/support_link"

type FlagsWindow = Window & { __flagsAnswered?: boolean }

/**
 * Answer PostHog's onFeatureFlags with the given flags: intercept the client
 * course-v3.tsx assigns to window.posthog and replace its onFeatureFlags.
 * window.__flagsAnswered turns true once the answer has been handled.
 */
const answerFlags = (page: Page, flags: string[]) =>
  page.addInitScript(flags => {
    type FlagsCallback = (
      flags: string[],
      variants: Record<string, string | boolean>,
      context?: { errorsLoading?: boolean }
    ) => void
    let client: unknown
    Object.defineProperty(window, "posthog", {
      configurable: true,
      get:          () => client,
      set:          (value: { onFeatureFlags: unknown }) => {
        value.onFeatureFlags = (callback: FlagsCallback) => {
          window.setTimeout(() => {
            callback(flags, {}, { errorsLoading: false })
            ;(window as FlagsWindow).__flagsAnswered = true
          })
          return () => undefined
        }
        client = value
      }
    })
  }, flags)

const waitForFlags = (page: Page) =>
  page.waitForFunction(() => (window as FlagsWindow).__flagsAnswered === true)

/**
 * Answer the Learn API's users/me, so the user menu renders right away instead
 * of after the real request fails.
 */
const answerUserMe = (page: Page, loggedIn: boolean) =>
  page.route(/\/api\/v0\/users\/me\//, route => {
    const request = route.request().headers()
    const headers = {
      "access-control-allow-origin":      request.origin ?? "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers":
        request["access-control-request-headers"] ?? "*"
    }
    return route.request().method() === "OPTIONS" ?
      route.fulfill({ status: 204, headers }) :
      route.fulfill({
        headers,
        json: loggedIn ?
          { id: 1, is_authenticated: true, profile: { name: "Test User" } } :
          { is_authenticated: false }
      })
  })

// The user menu's own control: a log in link, or a menu button when logged in.
const MOBILE_USER_MENU = ".mit-learn-user-menu-container :is(a, button)"

type Box = { left: number; right: number; width: number; height: number }

/**
 * Boxes in the mobile header, measured in one pass, since the user menu
 * mounts late and shifts the row.
 */
const measureMobileHeader = (page: Page) =>
  page.locator(".mit-learn-header-mobile").evaluate((el, userMenu) => {
    const box = (sel: string): Box =>
      el.querySelector(sel)!.getBoundingClientRect().toJSON()
    return {
      searchIcon:  box(".mit-learn-search-button svg"),
      support:     box(".mit-learn-support-button"),
      supportIcon: box(".mit-learn-support-button svg"),
      user:        box(userMenu),
      mitLogo:     box(".mit-logo-link")
    }
  }, MOBILE_USER_MENU)

test.describe("MIT Learn Header", () => {
  test("Header is visible and contains MIT Learn logo", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/")

    const header = page.locator("#mit-learn-header")
    await expect(header).toBeVisible()

    const logo = header.locator(".mit-learn-logo").first()
    await expect(logo).toBeVisible()
    await expect(logo).toHaveAttribute("alt", "MIT Learn")
  })

  test("Header contains MIT logo linking to mit.edu", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/")

    const mitLogoLink = page.locator(".mit-logo-link").first()
    await expect(mitLogoLink).toHaveAttribute("href", "https://mit.edu/")
    await expect(mitLogoLink).toHaveAttribute("target", "_blank")
  })

  test("Search button links to search page", async ({ page, siteAlias }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/")

    const searchButton = page.locator(".mit-learn-search-button").first()
    await expect(searchButton).toBeVisible()
    // Check that href ends with /search (base URL may vary by environment)
    await expect(searchButton).toHaveAttribute("href", /\/search$/)
  })

  test.describe("Support link", () => {
    // The offline bundle doesn't load PostHog, so the link never shows there.
    test.beforeEach(({ siteAlias }) => {
      test.skip(siteAlias !== "course-v3", "Online only")
    })

    test("is hidden while the support-page flag is off", async ({
      page,
      siteAlias
    }) => {
      await answerFlags(page, [])
      const course = new CoursePage(page, siteAlias)
      await course.goto("/")
      await waitForFlags(page)

      // One link each in the desktop and mobile header.
      const supportLinks = page.locator(".mit-learn-support-button")
      await expect(supportLinks).toHaveCount(2)
      await expect(supportLinks.first()).toBeHidden()
      await expect(supportLinks.last()).toBeHidden()
    })

    test("sits after search and links to /support when the support-page flag is on", async ({
      page,
      siteAlias
    }) => {
      await answerFlags(page, [SUPPORT_PAGE_FLAG])
      const course = new CoursePage(page, siteAlias)
      await course.goto("/")

      const header = page.locator(".mit-learn-header-desktop")
      const supportLink = header.getByRole("link", {
        name: "Support open education"
      })
      await expect(supportLink).toBeVisible()
      await expect(supportLink).toHaveAttribute("href", /\/support$/)

      // Two 40px icon buttons, 16px apart, as in the Figma top nav. Measured
      // in one pass, since the user menu mounts later and shifts both.
      const [searchBox, supportBox] = await header.evaluate(el =>
        [".mit-learn-search-button", ".mit-learn-support-button"].map(sel =>
          el.querySelector(sel)!.getBoundingClientRect().toJSON()
        )
      )
      expect([searchBox.width, searchBox.height]).toEqual([40, 40])
      expect([supportBox.width, supportBox.height]).toEqual([40, 40])
      expect(supportBox.y).toBe(searchBox.y)
      expect(supportBox.x - searchBox.right).toBeCloseTo(16)

      // Figma's hover state brightens the icon and adds no background.
      // Hover again if the user menu shifts the link from under the pointer.
      const icon = supportLink.locator("svg")
      await expect(icon).toHaveCSS("opacity", "0.5")
      await expect(async () => {
        await supportLink.hover()
        await expect(icon).toHaveCSS("opacity", "1", { timeout: 1000 })
        await expect(supportLink).toHaveCSS(
          "background-color",
          "rgba(0, 0, 0, 0)",
          { timeout: 1000 }
        )
      }).toPass()
    })

    // Phones and tablets get the mobile header.
    for (const width of [375, 991]) {
      test(`shows in the ${width}px header with icons 20px apart when the support-page flag is on`, async ({
        page,
        siteAlias
      }) => {
        await page.setViewportSize({ width, height: 812 })
        await answerFlags(page, [SUPPORT_PAGE_FLAG])
        await answerUserMe(page, false)
        const course = new CoursePage(page, siteAlias)
        await course.goto("/")

        const header = page.locator(".mit-learn-header-mobile")
        const supportLink = header.getByRole("link", {
          name: "Support open education"
        })
        await expect(supportLink).toBeVisible()
        await expect(supportLink).toHaveAttribute("href", /\/support$/)
        await expect(header.locator(MOBILE_USER_MENU)).toBeVisible()

        const boxes = await measureMobileHeader(page)
        expect([boxes.support.width, boxes.support.height]).toEqual([40, 40])
        expect(boxes.supportIcon.left - boxes.searchIcon.right).toBeCloseTo(20)
        expect(boxes.user.left - boxes.supportIcon.right).toBeCloseTo(20)
        expect(boxes.mitLogo.right).toBeLessThanOrEqual(width - 16)

        // Search keeps its hover background here, unlike on desktop.
        const search = page.locator(
          ".mit-learn-header-mobile .mit-learn-search-button"
        )
        await expect(async () => {
          await search.hover()
          await expect(search).toHaveCSS(
            "background-color",
            "rgba(255, 255, 255, 0.1)",
            { timeout: 1000 }
          )
        }).toPass()
      })
    }

    test("fits the 375px header when logged in and the support-page flag is on", async ({
      page,
      siteAlias
    }) => {
      await page.setViewportSize({ width: 375, height: 812 })
      await answerFlags(page, [SUPPORT_PAGE_FLAG])
      await answerUserMe(page, true)
      const course = new CoursePage(page, siteAlias)
      await course.goto("/")

      // Logged in, the user menu shows the avatar and a down arrow.
      const header = page.locator(".mit-learn-header-mobile")
      await expect(
        header.getByRole("button", { name: "User Menu" })
      ).toBeVisible()
      await expect(
        header.getByRole("link", { name: "Support open education" })
      ).toBeVisible()

      const boxes = await measureMobileHeader(page)
      expect(boxes.user.left - boxes.supportIcon.right).toBeCloseTo(20)
      expect(boxes.mitLogo.right).toBeLessThanOrEqual(375)
    })
  })

  test("Menu button opens navigation drawer", async ({ page, siteAlias }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/")

    const navDrawer = page.locator("#mit-learn-nav-drawer")
    await expect(navDrawer).toHaveAttribute("inert", "")
    await expect(navDrawer).not.toHaveClass(/open/)

    // Click menu button (desktop or mobile depending on viewport)
    const menuButton = page.locator(".mit-learn-menu-button").first()
    await expect(menuButton).toHaveAttribute("aria-expanded", "false")
    await menuButton.click()

    await expect(navDrawer).toHaveClass(/open/)
    await expect(menuButton).toHaveAttribute("aria-expanded", "true")
    await expect(navDrawer).not.toHaveAttribute("inert", "")
  })

  test("Navigation drawer contains Learn section with correct links", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/")

    // Open drawer
    const menuButton = page.locator(".mit-learn-menu-button").first()
    await menuButton.click()

    const navDrawer = page.locator("#mit-learn-nav-drawer")
    await expect(navDrawer).toHaveClass(/open/)
    await expect(navDrawer).not.toHaveAttribute("inert", "")

    // Check Learn section links - verify path patterns (base URL may vary by environment)
    const coursesLink = navDrawer.getByRole("link", {
      name: /Courses Single courses/i
    })
    await expect(coursesLink).toHaveAttribute(
      "href",
      /\/search\?resource_type=course$/
    )

    const programsLink = navDrawer.getByRole("link", {
      name: /Programs A series/i
    })
    await expect(programsLink).toHaveAttribute(
      "href",
      /\/search\?resource_type=program$/
    )

    const materialsLink = navDrawer.getByRole("link", {
      name: /Learning Materials/i
    })
    await expect(materialsLink).toHaveAttribute(
      "href",
      /\/search\?resource_type=learning_material$/
    )
  })

  test("Close button closes navigation drawer", async ({ page, siteAlias }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/")

    // Open drawer
    const menuButton = page.locator(".mit-learn-menu-button").first()
    await menuButton.click()

    const navDrawer = page.locator("#mit-learn-nav-drawer")
    await expect(navDrawer).toHaveClass(/open/)
    await expect(menuButton).toHaveAttribute("aria-expanded", "true")
    await expect(navDrawer).not.toHaveAttribute("inert", "")

    // Close drawer
    const closeButton = page.locator("#mit-learn-nav-close")
    await closeButton.click()

    await expect(navDrawer).not.toHaveClass(/open/)
    await expect(menuButton).toHaveAttribute("aria-expanded", "false")
    await expect(navDrawer).toHaveAttribute("inert", "")
  })

  test("Clicking backdrop closes navigation drawer", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/")

    // Open drawer
    const menuButton = page.locator(".mit-learn-menu-button").first()
    await menuButton.click()

    const navDrawer = page.locator("#mit-learn-nav-drawer")
    await expect(navDrawer).toHaveClass(/open/)
    await expect(menuButton).toHaveAttribute("aria-expanded", "true")
    await expect(navDrawer).not.toHaveAttribute("inert", "")

    // Click backdrop
    const backdrop = page.locator("#mit-learn-nav-backdrop")
    await backdrop.click({ force: true })

    await expect(navDrawer).not.toHaveClass(/open/)
    await expect(menuButton).toHaveAttribute("aria-expanded", "false")
    await expect(navDrawer).toHaveAttribute("inert", "")
  })

  test("Mobile course menu is sticky and closed by default", async ({
    page,
    siteAlias
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/assignments")

    const mobileMenuWrapper = page.locator(".mobile-nav-div")
    const menuToggle = page.locator("#mobile-course-menu-toggle-v3")

    await expect(mobileMenuWrapper).toBeVisible()
    await expect(mobileMenuWrapper).toHaveCSS("position", "sticky")
    await expect(mobileMenuWrapper).toHaveCSS("top", "60px")
    await expect(menuToggle).toHaveAttribute("aria-expanded", "false")
  })

  test("Mobile course menu has high z-index for sticky layering", async ({
    page,
    siteAlias
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/assignments")

    const mobileMenuWrapper = page.locator(".mobile-nav-div")
    await expect(mobileMenuWrapper).toBeVisible()
    await expect(mobileMenuWrapper).toHaveCSS("z-index", "1000")
  })

  test("Mobile course menu is closed by default on every page", async ({
    page,
    siteAlias
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const course = new CoursePage(page, siteAlias)

    // Check on the syllabus page
    await course.goto("/pages/syllabus")
    const menuToggleSyllabus = page.locator("#mobile-course-menu-toggle-v3")
    await expect(menuToggleSyllabus).toHaveAttribute("aria-expanded", "false")

    // Navigate to a different page
    await course.goto("/pages/subscripts-and-superscripts")
    const menuToggleSubscripts = page.locator("#mobile-course-menu-toggle-v3")
    await expect(menuToggleSubscripts).toHaveAttribute("aria-expanded", "false")
  })

  test("Mobile course menu resets to closed after navigation", async ({
    page,
    siteAlias
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/assignments")

    const menuToggle = page.locator("#mobile-course-menu-toggle-v3")
    await menuToggle.click()
    await expect(menuToggle).toHaveAttribute("aria-expanded", "true")

    const firstLink = page.locator("#mobile-course-menu-items a").first()
    await firstLink.click()

    const nextPageMenuToggle = page.locator("#mobile-course-menu-toggle-v3")
    await expect(nextPageMenuToggle).toHaveAttribute("aria-expanded", "false")
  })

  test("Mobile course menu toggles open and closed on button click", async ({
    page,
    siteAlias
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/assignments")

    const menuToggle = page.locator("#mobile-course-menu-toggle-v3")
    await expect(menuToggle).toHaveAttribute("aria-expanded", "false")

    await menuToggle.click()
    await expect(menuToggle).toHaveAttribute("aria-expanded", "true")

    await menuToggle.click()
    await expect(menuToggle).toHaveAttribute("aria-expanded", "false")
  })

  test("Mobile course menu collapses when clicking outside", async ({
    page,
    siteAlias
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/assignments")

    const menuToggle = page.locator("#mobile-course-menu-toggle-v3")
    await menuToggle.click()
    await expect(menuToggle).toHaveAttribute("aria-expanded", "true")

    // Click on the page content area outside the menu
    await page.locator(".course-banner-v3").click()
    await expect(menuToggle).toHaveAttribute("aria-expanded", "false")
  })

  test("Mobile course menu handles multiple rapid toggles", async ({
    page,
    siteAlias
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/assignments")

    const menuToggle = page.locator("#mobile-course-menu-toggle-v3")

    // Rapid toggles: closed → open → closed → open
    await menuToggle.click()
    await menuToggle.click()
    await menuToggle.click()

    await expect(menuToggle).toHaveAttribute("aria-expanded", "true")
  })

  test("Mobile course menu items are actually hidden when collapsed and visible when expanded", async ({
    page,
    siteAlias
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/assignments")

    const menuToggle = page.locator("#mobile-course-menu-toggle-v3")
    const menuItems = page.locator("#mobile-course-menu-items")

    await expect(menuToggle).toHaveAttribute("aria-expanded", "false")
    await expect(menuItems).toBeHidden()

    await menuToggle.click()
    await expect(menuToggle).toHaveAttribute("aria-expanded", "true")
    await expect(menuItems).toBeVisible()
  })

  test("Mobile course menu toggle and info button change background color on hover", async ({
    page,
    siteAlias
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/assignments")

    const menuToggle = page.locator("#mobile-course-menu-toggle-v3")
    await menuToggle.hover()
    await expect(menuToggle).toHaveCSS("background-color", "rgb(74, 80, 86)")

    const infoToggle = page.locator("#mobile-course-info-toggle")
    await infoToggle.hover()
    await expect(infoToggle).toHaveCSS("background-color", "rgb(108, 116, 125)")
  })

  test("Mobile course menu toggle and info button show a focus outline on keyboard focus", async ({
    page,
    siteAlias
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/assignments")

    const menuToggle = page.locator("#mobile-course-menu-toggle-v3")
    const infoToggle = page.locator("#mobile-course-info-toggle")

    // Tab/Shift+Tab are real keyboard transitions, so the newly focused
    // element always matches :focus-visible, regardless of how the
    // previously focused element got focus.
    await menuToggle.focus()
    await page.keyboard.press("Tab")
    await expect(infoToggle).toBeFocused()
    await expect(infoToggle).toHaveCSS("outline-color", "rgb(255, 255, 255)")
    await expect(infoToggle).toHaveCSS("outline-style", "solid")

    await page.keyboard.press("Shift+Tab")
    await expect(menuToggle).toBeFocused()
    await expect(menuToggle).toHaveCSS("outline-color", "rgb(255, 255, 255)")
    await expect(menuToggle).toHaveCSS("outline-style", "solid")
  })

  test("Opening the Explore MIT drawer closes an already-open Course Info drawer", async ({
    page,
    siteAlias
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const course = new CoursePage(page, siteAlias)
    await course.goto("/resources/file_pdf")

    const infoDrawer = page.locator("#course-info-drawer")
    const infoToggle = page.locator("#mobile-course-info-toggle")
    await infoToggle.click({ force: true })
    await expect(infoDrawer).toHaveClass(/in/)

    const exploreDrawer = page.locator("#mit-learn-nav-drawer")
    const exploreButton = page.locator("#mit-learn-menu-button-mobile")
    await exploreButton.click({ force: true })

    await expect(exploreDrawer).toHaveClass(/open/)
    await expect(infoDrawer).not.toHaveClass(/in/)
  })
})
