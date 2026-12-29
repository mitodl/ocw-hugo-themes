import { isApiSuccessful } from "./util"
import { captureException } from "@sentry/browser"
import {
  buildSearchQuery,
  SearchQueryParams
} from "@mitodl/course-search-utils"
import {
  buildLearnSearchUrl,
  hasSearchText,
  learnResponseToSearchResults,
  LearnSearchResponse
} from "./learn_search"

/** The API a search uses, which Sentry shows as the `search-api` tag. */
type SearchApi = "open" | "learn"

/** How long a Learn search may take before it counts as failed. */
const LEARN_TIMEOUT_MS = 30_000

/**
 * Sends a search request and returns its response, or `{ apiFailed: true }`
 * (reported to Sentry) when the request fails.
 */
const fetchSearchResponse = async (
  searchApi: SearchApi,
  params: SearchQueryParams,
  request: () => Promise<Response>
) => {
  // for now
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let results: any = {}

  try {
    const response = await request()

    if (isApiSuccessful(response.status)) {
      results = await response.json()
    } else {
      const additionalData = {
        tags: {
          "search-api":      searchApi,
          "search-url":      window.location.href,
          "api-status":      response?.status,
          "api-status-text": response?.statusText
        },
        level: "error",
        extra: { "Search Query Params": JSON.stringify(params) }
      }
      captureException(new Error("Search API failed"), additionalData)
      results["apiFailed"] = true
    }
  } catch (e) {
    captureException(e, { tags: { "search-api": searchApi } })
    results["apiFailed"] = true
  }

  return results
}

/** Searches the open.mit.edu search API. */
export const search = async (params: SearchQueryParams) =>
  fetchSearchResponse("open", params, () =>
    fetch(process.env.SEARCH_API_URL, {
      method:  "POST",
      body:    JSON.stringify(buildSearchQuery(params)),
      headers: new Headers({
        "Content-Type": "application/json",
        Accept:         "application/json"
      })
    })
  )

/**
 * A signal that aborts a request, or the reading of its response, after `ms`.
 * It does nothing to one that has finished. AbortSignal.timeout does the same,
 * but Safari only has it from version 16.
 */
const timeoutSignal = (ms: number): AbortSignal => {
  const controller = new AbortController()
  setTimeout(() => controller.abort(new Error("Search API timed out")), ms)
  return controller.signal
}

/**
 * The latest Learn text search, whose response holds all of its matches. It's
 * set as soon as the request is sent, so that searches for the same text share
 * that request while it loads.
 */
let latestTextSearch: {
  url: string
  response: ReturnType<typeof fetchSearchResponse>
} | null = null

/**
 * Learn's response in the shape of `search`'s results, or `{ apiFailed: true }`
 * (reported to Sentry) when it can't be read.
 */
const readLearnResponse = (
  data: LearnSearchResponse,
  params: SearchQueryParams
) => {
  try {
    return learnResponseToSearchResults(data, params)
  } catch (e) {
    captureException(e, { tags: { "search-api": "learn" } })
    return { apiFailed: true }
  }
}

/**
 * Searches MIT Learn's search API, returning results in the same shape as
 * `search`. A text search is requested once, and its filters, counts and later
 * pages all come from that response. Asking Learn again can give a different
 * order and number of results, which would repeat some courses and skip others.
 */
export const searchLearn = async (params: SearchQueryParams) => {
  const url = buildLearnSearchUrl(params)
  const request =
    latestTextSearch?.url === url ?
      latestTextSearch :
      {
        url,
        response: fetchSearchResponse("learn", params, () =>
          fetch(url, {
            headers: new Headers({ Accept: "application/json" }),
            signal:  timeoutSignal(LEARN_TIMEOUT_MS)
          })
        )
      }
  if (hasSearchText(params)) {
    latestTextSearch = request
  }

  const data = await request.response
  const results = data?.apiFailed ? data : readLearnResponse(data, params)

  // Only a response that can be read and has courses is kept. After any other,
  // searching for the same text asks Learn again.
  const keepResponse = !results.apiFailed && data.results.length > 0
  if (!keepResponse && latestTextSearch === request) {
    latestTextSearch = null
  }
  return results
}
