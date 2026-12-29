import { search, searchLearn } from "./api"
import { FetchMock } from "jest-fetch-mock"
import { SearchQueryParams } from "@mitodl/course-search-utils"

jest.mock("@mitodl/course-search-utils", () => ({
  ...jest.requireActual("@mitodl/course-search-utils"),
  __esModule:       true,
  buildSearchQuery: jest.fn(params => ({ searchFor: params }))
}))

const mockFetch = fetch as FetchMock

describe("API module", () => {
  beforeEach(() => {
    mockFetch.resetMocks()
  })

  it("should run a search", () => {
    mockFetch.doMock().mockResponse(JSON.stringify({}))
    search({ text: "my text!" })
    expect(mockFetch.mock.calls[0]).toEqual([
      process.env.SEARCH_API_URL,
      {
        method: "POST",
        body:   JSON.stringify({
          searchFor: {
            text: "my text!"
          }
        }),
        headers: new Headers({
          "Content-Type": "application/json",
          Accept:         "application/json"
        })
      }
    ])
  })

  describe("searchLearn", () => {
    beforeEach(() => {
      process.env.MIT_LEARN_API_BASE_URL = "https://api.learn.example.com"
    })

    afterEach(() => {
      delete process.env.MIT_LEARN_API_BASE_URL
    })

    it("should run a search against the Learn API", async () => {
      mockFetch.mockResponse(
        JSON.stringify({
          count:    0,
          results:  [],
          metadata: { aggregations: {}, suggest: [] }
        })
      )

      const results = await searchLearn({ text: "my text!" })

      const [url, options] = mockFetch.mock.calls[0]
      const { origin, pathname, searchParams } = new URL(url as string)
      expect(`${origin}${pathname}`).toBe(
        "https://api.learn.example.com/api/v0/vector_learning_resources_search/"
      )
      expect(searchParams.get("q")).toBe("my text!")
      expect((options?.headers as Headers).get("Accept")).toBe(
        "application/json"
      )
      expect(results).toEqual({
        hits:         { total: 0, hits: [] },
        aggregations: {},
        suggest:      []
      })
    })

    describe("paging", () => {
      const course = (id: number) => ({
        id,
        course: { course_numbers: [] },
        runs:   []
      })
      const respondWith = (...ids: number[]) =>
        mockFetch.mockResponseOnce(
          JSON.stringify({ count: ids.length, results: ids.map(course) })
        )
      const searchIds = async (params: SearchQueryParams) =>
        (await searchLearn({ size: 2, ...params })).hits.hits.map(
          (hit: { _source: { id: number } }) => hit._source.id
        )

      it("cuts a text search's later pages from its first response", async () => {
        respondWith(1, 2, 3)
        // What Learn could answer if it were asked again
        respondWith(3, 1)

        expect(await searchIds({ text: "geometry", from: 0 })).toEqual([1, 2])
        expect(await searchIds({ text: "geometry", from: 2 })).toEqual([3])
        expect(mockFetch).toHaveBeenCalledTimes(1)
      })

      it("only runs a new text search when the text changes", async () => {
        respondWith(1, 2, 3)
        respondWith(4, 5, 6)
        const filtered = { activeFacets: { level: ["Graduate"] } }

        expect(await searchIds({ text: "algebra", from: 0 })).toEqual([1, 2])
        expect(await searchIds({ text: "algebra", from: 0 })).toEqual([1, 2])
        // These courses have no level
        expect(await searchIds({ text: "algebra", ...filtered })).toEqual([])
        expect(mockFetch).toHaveBeenCalledTimes(1)

        expect(await searchIds({ text: "physics", from: 0 })).toEqual([4, 5])
        expect(mockFetch).toHaveBeenCalledTimes(2)
      })

      it("asks again after a failed text search", async () => {
        mockFetch.mockResponseOnce("", { status: 500 })
        respondWith(1, 2)

        expect(await searchLearn({ text: "calculus" })).toEqual({
          apiFailed: true
        })
        expect(await searchIds({ text: "calculus" })).toEqual([1, 2])
      })

      it("requests every page when there's no search text", async () => {
        respondWith(1, 2)
        respondWith(3, 4)

        expect(await searchIds({ from: 0 })).toEqual([1, 2])
        expect(await searchIds({ from: 2 })).toEqual([3, 4])
        expect(mockFetch).toHaveBeenCalledTimes(2)
      })
    })

    it("should flag a failed search", async () => {
      mockFetch.mockResponse("", { status: 400 })

      expect(await searchLearn({ text: "failing text" })).toEqual({
        apiFailed: true
      })
    })
  })
})
