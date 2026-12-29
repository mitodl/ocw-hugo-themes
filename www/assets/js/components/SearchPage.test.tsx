import { fireEvent, render, screen, within } from "@testing-library/react"
import user from "@testing-library/user-event"
import { act } from "react"
import { search, searchLearn } from "../lib/api"
import { times } from "ramda"
import {
  INITIAL_FACET_STATE,
  LearningResourceType,
  serializeSearchParams
} from "@mitodl/course-search-utils"

import SearchPage from "./SearchPage"

import { DEFAULT_UI_PAGE_SIZE, COMPACT_UI_PAGE_SIZE } from "../lib/constants"

import { makeCourseResult } from "../factories/search"
import { createMemoryHistory, InitialEntry } from "history"

const mockGetResults = () =>
  times(() => makeCourseResult(), DEFAULT_UI_PAGE_SIZE).map(result => ({
    _source: result
  }))

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let resolver = (_extraData?: any) => {
  // pass
}

const resolveSearch = (extraData = {}) =>
  act(async () => {
    resolver(extraData)
  })

jest.mock("../lib/api", () => {
  const mockSearch = async () =>
    new Promise(resolve => {
      resolver = (extraData = {}) => {
        const results = mockGetResults()
        resolve({
          hits: { hits: results, total: results.length },
          ...extraData
        })
      }
    })
  return {
    __esModule:  true,
    search:      jest.fn(mockSearch),
    searchLearn: jest.fn(mockSearch)
  }
})
const spySearch = jest.mocked(search)
const spySearchLearn = jest.mocked(searchLearn)

const defaultCourseFacets = {
  ...INITIAL_FACET_STATE,
  type:       [LearningResourceType.Course],
  offered_by: ["OCW"]
}

const defaultResourceFacets = {
  ...INITIAL_FACET_STATE,
  type:       [LearningResourceType.ResourceFile],
  offered_by: ["OCW"]
}

describe("SearchPage component", () => {
  const renderComponent = (searchParam = "", learnSearch = false) => {
    const initialEntry: InitialEntry = { search: searchParam }
    const history = createMemoryHistory({ initialEntries: [initialEntry] })
    const result = render(
      <SearchPage history={history} learnSearch={learnSearch} />
    )
    return { ...result, history }
  }

  //
  ;[
    { text: "", activeFacets: {} },
    { text: "amazing text!", activeFacets: {} },
    {
      text:         "great search",
      activeFacets: { topics: ["Mathematics"] }
    },
    {
      text:         "",
      activeFacets: { topics: ["Science"] }
    }
  ].forEach(params => {
    test(`should search at startup with ${serializeSearchParams(
      params
    )}`, async () => {
      const searchString = serializeSearchParams(params)
      renderComponent(searchString)

      expect(spySearch.mock.calls[0]).toEqual([
        {
          text:         params.text,
          from:         0,
          size:         DEFAULT_UI_PAGE_SIZE,
          activeFacets: {
            ...defaultCourseFacets,
            ...params.activeFacets
          },
          aggregations: [
            "department_name",
            "level",
            "topics",
            "course_feature_tags"
          ],
          sort: null
        }
      ])
    })
  })

  test("the user can update the search text and submit", async () => {
    renderComponent()
    await resolveSearch()

    const searchInput = screen.getByRole("searchbox")

    await user.type(searchInput, "New Search Text")
    await user.click(screen.getByRole("button", { name: "Search" }))

    await resolveSearch()

    expect(spySearch.mock.calls).toEqual([
      [
        {
          text:         "",
          from:         0,
          size:         DEFAULT_UI_PAGE_SIZE,
          activeFacets: defaultCourseFacets,
          sort:         null,
          aggregations: [
            "department_name",
            "level",
            "topics",
            "course_feature_tags"
          ]
        }
      ],
      [
        {
          text:         "New Search Text",
          from:         0,
          size:         DEFAULT_UI_PAGE_SIZE,
          activeFacets: defaultCourseFacets,
          sort:         null,
          aggregations: [
            "department_name",
            "level",
            "topics",
            "course_feature_tags"
          ]
        }
      ]
    ])

    const searchResults = screen.getAllByRole("article")
    expect(searchResults.length).toBe(DEFAULT_UI_PAGE_SIZE)
  })

  test("the user can switch to resource search", async () => {
    const parameters = {
      text:         "Math 101",
      activeFacets: {
        topics:              ["Mathematics"],
        course_feature_tags: ["Exams", "Problem Set Solutions"]
      }
    }
    const searchString = serializeSearchParams(parameters)
    renderComponent(searchString)
    await resolveSearch()

    await user.click(screen.getByRole("button", { name: "Resources" }))

    await resolveSearch()

    expect(spySearch.mock.calls).toEqual([
      [
        {
          text:         parameters.text,
          from:         0,
          size:         DEFAULT_UI_PAGE_SIZE,
          activeFacets: { ...defaultCourseFacets, ...parameters.activeFacets },
          sort:         null,
          aggregations: [
            "department_name",
            "level",
            "topics",
            "course_feature_tags"
          ]
        }
      ],
      [
        {
          text:         parameters.text,
          from:         0,
          size:         DEFAULT_UI_PAGE_SIZE,
          activeFacets: {
            ...defaultResourceFacets,
            ...{ topics: ["Mathematics"] }
          },
          sort:         null,
          aggregations: ["resource_type", "topics"]
        }
      ]
    ])

    const searchResults = screen.getAllByRole("article")
    expect(searchResults.length).toBe(DEFAULT_UI_PAGE_SIZE)
  })

  test("should show suggestions if present on the search result", async () => {
    const parameters = {
      text: "Mothemotocs"
    }
    const searchString = serializeSearchParams(parameters)
    renderComponent(searchString)
    await resolveSearch({
      suggest: ["mathematics"]
    })

    const suggestionContainer = screen.getByText(/Did you mean/)
    expect(suggestionContainer).toBeInTheDocument()

    await user.click(screen.getByRole("link", { name: "mathematics" }))

    expect(screen.getByRole("searchbox")).toHaveValue("mathematics")
    expect(
      screen.queryByText(content => content.includes("Did you mean"))
    ).not.toBeInTheDocument()
  })

  test("should not show suggestion if it is the same as query minus quotes, case", async () => {
    const parameters = {
      text: ' "Mathematics: Basic Principles!" '
    }
    const searchString = serializeSearchParams(parameters)
    renderComponent(searchString)
    await resolveSearch({
      suggest: ["mathematics basic principles"]
    })

    expect(
      screen.queryByText(content => content.includes("Did you mean"))
    ).not.toBeInTheDocument()
  })

  it("should allow the user to toggle sort", async () => {
    const sortParam = "-sortablefieldname"
    const parameters = {
      sort: { field: sortParam, option: "asc" }
    }
    const searchString = serializeSearchParams(parameters)
    renderComponent(searchString)
    await resolveSearch()

    const sortSelect = screen.getByRole("combobox", { name: "Sort by" })

    const sortOptions = Array.from(sortSelect.querySelectorAll("option")).map(
      opt => opt.value
    )
    await user.selectOptions(sortSelect, sortOptions[1])

    expect(spySearch).toHaveBeenCalledTimes(2)
    expect(spySearch.mock.calls[1][0].text).toBe("")
  })

  it("should allow the user to toggle the layout", async () => {
    renderComponent(serializeSearchParams({}))
    await resolveSearch()

    const compactViewButton = screen.getByRole("button", {
      name: "show compact results"
    })
    await user.click(compactViewButton)

    expect(spySearch.mock.calls[0][0].size).toEqual(DEFAULT_UI_PAGE_SIZE)
    expect(spySearch.mock.calls[1][0].size).toEqual(COMPACT_UI_PAGE_SIZE)
  })

  it("should display the number of results", async () => {
    renderComponent()
    await resolveSearch()

    const resultsElement = screen.getByText(/results$/i)
    expect(resultsElement).toBeInTheDocument()

    const resultsContainer = screen
      .getByText(/results$/i)
      .closest(".results-total")
    expect(resultsContainer).toHaveAttribute("aria-live", "polite")
    expect(resultsContainer).toHaveAttribute("aria-atomic", "true")
  })

  //
  ;(
    [
      [LearningResourceType.Course, true],
      [LearningResourceType.ResourceFile, false]
    ] as const
  ).forEach(([type, sortExists]) => {
    it(`${
      sortExists ? "should" : "shouldn't"
    } show the sort option if the user is on the ${type} page`, async () => {
      const parameters = {
        activeFacets: {
          type: [type]
        }
      }
      const searchString = serializeSearchParams(parameters)
      renderComponent(searchString)
      await resolveSearch()

      const sortByText = screen.queryByText("Sort by")
      expect(!!sortByText).toBe(sortExists)
    })
  })

  it("should show spinner when searching", async () => {
    renderComponent()
    await resolveSearch()

    const searchInput = screen.getByRole("searchbox")
    await user.type(searchInput, "New Search Text")

    await user.click(screen.getByRole("button", { name: "Search" }))

    const feedContainer = screen.getByRole("feed")
    expect(feedContainer).toHaveAttribute("aria-busy", "true")
    await resolveSearch()
    expect(feedContainer).toHaveAttribute("aria-busy", "false")
  })

  test("should support InfiniteScroll-ing", async () => {
    renderComponent()
    await resolveSearch()

    const feed = screen.getByRole("feed")
    const searchResults = within(feed).getAllByRole("article")
    expect(searchResults.length).toBe(DEFAULT_UI_PAGE_SIZE)
  })

  test("clears the error from a failed search on the next search", async () => {
    renderComponent()
    await resolveSearch({ apiFailed: true })
    expect(screen.getByText(/Something went wrong/)).toBeInTheDocument()
    expect(screen.queryAllByRole("article")).toHaveLength(0)

    await user.type(screen.getByRole("searchbox"), "physics{Enter}")
    expect(screen.queryByText(/Something went wrong/)).not.toBeInTheDocument()
    await resolveSearch()

    expect(screen.queryByText(/Something went wrong/)).not.toBeInTheDocument()
    expect(screen.getAllByRole("article")).toHaveLength(DEFAULT_UI_PAGE_SIZE)
  })

  test("keeps the results so far when loading more fails, and stops there", async () => {
    renderComponent()
    const total = DEFAULT_UI_PAGE_SIZE * 5
    await resolveSearch({ hits: { hits: mockGetResults(), total } })

    // jsdom has no layout: the scroller must be told the list is visible, and
    // then any scroll counts as reaching the end
    const offsetParent = jest
      .spyOn(HTMLElement.prototype, "offsetParent", "get")
      .mockImplementation(function(this: HTMLElement) {
        return this === document.body ? null : document.body
      })
    const scroll = () => act(async () => void fireEvent.scroll(window))
    const searches = spySearch.mock.calls.length
    await scroll()
    expect(spySearch).toHaveBeenCalledTimes(searches + 1)
    await resolveSearch({ apiFailed: true })

    expect(screen.getAllByRole("article")).toHaveLength(DEFAULT_UI_PAGE_SIZE)
    expect(screen.getByText(/Something went wrong/)).toBeInTheDocument()
    await scroll()
    expect(spySearch).toHaveBeenCalledTimes(searches + 1)
    offsetParent.mockRestore()
  })

  describe("when searches overlap", () => {
    /** Submits a search, and returns a function that answers that search. */
    const startSearch = async (text: string) => {
      const searchInput = screen.getByRole("searchbox")
      await user.clear(searchInput)
      await user.type(searchInput, `${text}{Enter}`)
      const resolveThisSearch = resolver
      return (extraData = {}) =>
        act(async () => {
          resolveThisSearch(extraData)
        })
    }
    const oneCourse = (title: string) => ({
      hits: { hits: [{ _source: { ...makeCourseResult(), title } }], total: 1 }
    })
    const titles = () =>
      screen
        .queryAllByRole("article")
        .map(card => card.querySelector(".course-title")?.textContent)

    test.each([false, true])(
      "only the newest changes the results and the URL (Learn search: %s)",
      async learnSearch => {
        const { history } = renderComponent("", learnSearch)
        await resolveSearch()
        const resolveOlder = await startSearch("older")
        const resolveNewer = await startSearch("newer")

        await resolveNewer(oneCourse("Newer course"))
        await resolveOlder(oneCourse("Older course"))

        expect(titles()).toEqual(["Newer course"])
        expect(history.location.search).toBe("?q=newer")
      }
    )

    test("an older search's failure isn't shown with the newest one's results", async () => {
      renderComponent()
      await resolveSearch()
      const resolveOlder = await startSearch("older")
      const resolveNewer = await startSearch("newer")

      await resolveNewer(oneCourse("Newer course"))
      await resolveOlder({ apiFailed: true })

      expect(titles()).toEqual(["Newer course"])
      expect(screen.queryByText(/Something went wrong/)).not.toBeInTheDocument()
    })

    test("the page keeps loading until the newest is answered", async () => {
      renderComponent()
      await resolveSearch()
      const resolveOlder = await startSearch("older")
      const resolveNewer = await startSearch("newer")

      await resolveOlder(oneCourse("Older course"))
      expect(screen.getByRole("feed")).toHaveAttribute("aria-busy", "true")
      expect(titles()).toEqual([])

      await resolveNewer(oneCourse("Newer course"))
      expect(screen.getByRole("feed")).toHaveAttribute("aria-busy", "false")
      expect(titles()).toEqual(["Newer course"])
    })
  })

  test("should show spinner during initial load", async () => {
    renderComponent()

    await resolveSearch()

    const feedContainer = screen.getByRole("feed")
    expect(feedContainer).toHaveAttribute("aria-busy", "false")

    const searchResults = screen.getAllByRole("article")
    expect(searchResults.length).toBe(DEFAULT_UI_PAGE_SIZE)
  })

  test("expands aliased department facets in the search query", async () => {
    const searchString = serializeSearchParams({
      activeFacets: { department_name: ["Music"] }
    })
    renderComponent(searchString)
    await resolveSearch()

    expect(spySearch.mock.calls[0][0].activeFacets?.department_name).toEqual([
      "Music",
      "Music and Theater Arts"
    ])
  })

  test("merges aliased department buckets into a single facet count", async () => {
    renderComponent()
    await resolveSearch({
      aggregations: {
        department_name: {
          buckets: [
            { key: "Mathematics", doc_count: 10 },
            { key: "Music", doc_count: 5 },
            { key: "Music and Theater Arts", doc_count: 3 }
          ]
        }
      }
    })

    const departmentFacet = screen
      .getByText("Departments")
      .closest(".facets") as HTMLElement
    expect(departmentFacet).toBeInTheDocument()

    // the alias itself should not be shown
    expect(
      within(departmentFacet).queryByText("Music and Theater Arts")
    ).toBeNull()

    // the canonical department should show the combined count (5 + 3)
    const canonicalItem = within(departmentFacet)
      .getByText("Music")
      .closest(".facet-visible") as HTMLElement
    expect(
      within(canonicalItem).getByText("8", { selector: ".facet-count" })
    ).toBeInTheDocument()
  })

  test("should render filterable facets", async () => {
    renderComponent()
    await resolveSearch()

    expect(screen.getByText("Filters")).toBeInTheDocument()

    expect(
      screen.getByRole("button", { name: "Clear All" })
    ).toBeInTheDocument()

    const filterSection = screen
      .getByText("Filters")
      .closest(".active-search-filters")
    expect(filterSection).toBeInTheDocument()
  })
  test("searches open.mit.edu by default", async () => {
    renderComponent()
    await resolveSearch()

    expect(spySearch).toHaveBeenCalledTimes(1)
    expect(spySearchLearn).not.toHaveBeenCalled()
  })

  test.each([false, true])(
    "keeps OCW's topics and drops others (Learn search: %s)",
    async learnSearch => {
      renderComponent(
        serializeSearchParams({ activeFacets: { topics: ["AI", "Science"] } }),
        learnSearch
      )
      await resolveSearch()

      const spy = learnSearch ? spySearchLearn : spySearch
      expect(spy.mock.calls[0][0].activeFacets?.topics).toEqual(["Science"])
    }
  )

  describe("with Learn search", () => {
    const renderLearnSearch = (searchParam = "") =>
      renderComponent(searchParam, true)

    test("searches MIT Learn instead of open.mit.edu", async () => {
      renderLearnSearch(serializeSearchParams({ text: "physics" }))
      await resolveSearch()

      expect(spySearch).not.toHaveBeenCalled()
      expect(spySearchLearn).toHaveBeenCalledTimes(1)
      expect(spySearchLearn.mock.calls[0][0]).toEqual({
        text:         "physics",
        from:         0,
        size:         DEFAULT_UI_PAGE_SIZE,
        activeFacets: defaultCourseFacets,
        aggregations: [
          "department_name",
          "level",
          "topics",
          "course_feature_tags"
        ],
        sort: null
      })
      expect(screen.getAllByRole("article").length).toBe(DEFAULT_UI_PAGE_SIZE)
    })

    test("searches courses for links to the Resources tab", async () => {
      renderLearnSearch(
        serializeSearchParams({
          text:         "fourier",
          activeFacets: { type: [LearningResourceType.ResourceFile] }
        })
      )
      await resolveSearch()

      expect(spySearchLearn.mock.calls[0][0].activeFacets?.type).toEqual([
        LearningResourceType.Course
      ])
      expect(spySearchLearn.mock.calls[0][0].aggregations).toEqual([
        "department_name",
        "level",
        "topics",
        "course_feature_tags"
      ])
      expect(
        screen.queryByRole("button", { name: "Resources" })
      ).not.toBeInTheDocument()
    })

    test("has no sort menu, since Learn can't sort by MIT course number or date", async () => {
      renderLearnSearch(
        serializeSearchParams({
          sort: {
            field:  "department_course_numbers.sort_coursenum",
            option: "asc"
          }
        })
      )
      await resolveSearch()

      expect(screen.queryByText("Sort by")).not.toBeInTheDocument()
      expect(screen.queryByRole("combobox")).not.toBeInTheDocument()
    })
  })
})
