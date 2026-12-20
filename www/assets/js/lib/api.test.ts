import { search, searchLearn } from "./api"
import { FetchMock } from "jest-fetch-mock"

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

    it("should flag a failed search", async () => {
      mockFetch.mockResponse("", { status: 400 })

      expect(await searchLearn({ text: "my text!" })).toEqual({
        apiFailed: true
      })
    })
  })
})
