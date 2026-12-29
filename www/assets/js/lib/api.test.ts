import { search, searchLearn } from "./api"
import { FetchMock } from "jest-fetch-mock"
import { SearchQueryParams } from "@mitodl/course-search-utils"
import { captureException } from "@sentry/browser"

jest.mock("@mitodl/course-search-utils", () => ({
  ...jest.requireActual("@mitodl/course-search-utils"),
  __esModule:       true,
  buildSearchQuery: jest.fn(params => ({ searchFor: params }))
}))

jest.mock("@sentry/browser", () => ({
  __esModule:       true,
  captureException: jest.fn()
}))

const mockFetch = fetch as FetchMock

/** Runs a search the API refuses, then one that never reaches it. */
const failTwice = async (runSearch: typeof search) => {
  mockFetch.mockResponseOnce("", { status: 500 })
  mockFetch.mockRejectOnce(new TypeError("Failed to fetch"))
  await runSearch({ text: "refused" })
  await runSearch({ text: "unreachable" })
}

/** The message and `search-api` tag of each error sent to Sentry. */
const sentryReports = () =>
  jest
    .mocked(captureException)
    .mock.calls.map(([error, data]) => [
      error.message,
      data?.tags?.["search-api"]
    ])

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

  it("should tag its failures in Sentry", async () => {
    await failTwice(search)

    expect(sentryReports()).toEqual([
      ["Search API failed", "open"],
      ["Failed to fetch", "open"]
    ])
  })

  describe("searchLearn", () => {
    beforeEach(() => {
      process.env.MIT_LEARN_API_BASE_URL = "https://api.learn.example.com"
    })

    afterEach(() => {
      delete process.env.MIT_LEARN_API_BASE_URL
      jest.useRealTimers()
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

      it("sends one request for a text that's still loading", async () => {
        respondWith(1, 2, 3)
        // What Learn could answer if it were asked again
        respondWith(3, 1)

        const pages = await Promise.all([
          searchIds({ text: "optics", from: 0 }),
          searchIds({ text: "optics", from: 2 })
        ])

        expect(pages).toEqual([[1, 2], [3]])
        expect(mockFetch).toHaveBeenCalledTimes(1)
      })

      it.each([
        ["topology", { detail: "No results key" }],
        ["homology", null]
      ])(
        "asks again after a response it can't read (%s)",
        async (text, body) => {
          mockFetch.mockResponseOnce(JSON.stringify(body))
          respondWith(1, 2)

          expect(await searchLearn({ text })).toEqual({ apiFailed: true })
          expect(await searchIds({ text })).toEqual([1, 2])
          expect(captureException).toHaveBeenCalledTimes(1)
          expect(captureException).toHaveBeenCalledWith(expect.any(TypeError), {
            tags: { "search-api": "learn" }
          })
        }
      )

      it("fails on a later page it can't read, then asks again", async () => {
        const unreadable = { ...course(3), course: null }
        mockFetch.mockResponseOnce(
          JSON.stringify({
            count:   3,
            results: [course(1), course(2), unreadable]
          })
        )
        respondWith(1, 2, 3)

        const secondPage = { text: "rhetoric", from: 2, size: 2 }
        expect(await searchIds({ text: "rhetoric", from: 0 })).toEqual([1, 2])
        expect(await searchLearn(secondPage)).toEqual({ apiFailed: true })
        expect(await searchIds(secondPage)).toEqual([3])
      })

      it("asks again after an empty response", async () => {
        respondWith()
        respondWith(1, 2)

        expect(await searchIds({ text: "geology" })).toEqual([])
        expect(await searchIds({ text: "geology" })).toEqual([1, 2])
      })

      it("keeps a newer text's response when an older search fails", async () => {
        let failOlder = () => {
          // replaced once the older search is sent
        }
        mockFetch.mockResponseOnce(
          () =>
            new Promise(resolve => {
              failOlder = () => resolve({ body: "", init: { status: 500 } })
            })
        )
        respondWith(1, 2, 3)

        const older = searchLearn({ text: "anatomy" })
        expect(await searchIds({ text: "botany", from: 0 })).toEqual([1, 2])
        failOlder()
        expect(await older).toEqual({ apiFailed: true })

        expect(await searchIds({ text: "botany", from: 2 })).toEqual([3])
        expect(mockFetch).toHaveBeenCalledTimes(2)
      })

      it("gives up on a stuck search after 30 seconds, then asks again", async () => {
        // Like a real fetch: this one never answers, and fails when aborted
        mockFetch.mockImplementationOnce(
          (_url, options) =>
            new Promise((_resolve, reject) => {
              const signal = options?.signal
              signal?.addEventListener("abort", () => reject(signal.reason))
            })
        )
        respondWith(1, 2)

        jest.useFakeTimers()
        let results: unknown
        searchLearn({ text: "hydrology" }).then(answer => {
          results = answer
        })
        await jest.advanceTimersByTimeAsync(29_999)
        expect(results).toBeUndefined()
        await jest.advanceTimersByTimeAsync(1)
        expect(results).toEqual({ apiFailed: true })
        expect(sentryReports()).toEqual([["Search API timed out", "learn"]])

        jest.useRealTimers()
        expect(await searchIds({ text: "hydrology" })).toEqual([1, 2])
      })

      it("requests every page when there's no search text", async () => {
        respondWith(1, 2)
        respondWith(3, 4)

        expect(await searchIds({ from: 0 })).toEqual([1, 2])
        expect(await searchIds({ from: 2 })).toEqual([3, 4])
        expect(mockFetch).toHaveBeenCalledTimes(2)
      })
    })

    it("should tag its failures in Sentry", async () => {
      await failTwice(searchLearn)

      expect(sentryReports()).toEqual([
        ["Search API failed", "learn"],
        ["Failed to fetch", "learn"]
      ])
    })

    it("should flag a failed search", async () => {
      mockFetch.mockResponse("", { status: 400 })

      expect(await searchLearn({ text: "failing text" })).toEqual({
        apiFailed: true
      })
    })
  })
})
