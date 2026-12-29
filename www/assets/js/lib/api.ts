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

/**
 * Sends a search request and returns its results, or `{ apiFailed: true }`
 * (reported to Sentry) when the request fails.
 */
const fetchSearchResults = async (
  params: SearchQueryParams,
  request: () => Promise<Response>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  toResults: (data: any) => any = data => data
) => {
  // for now
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let results: any = {}

  try {
    const response = await request()

    if (isApiSuccessful(response.status)) {
      results = toResults(await response.json())
    } else {
      const additionalData = {
        tags: {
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
    captureException(e)
    results["apiFailed"] = true
  }

  return results
}

/** Searches the open.mit.edu search API. */
export const search = async (params: SearchQueryParams) =>
  fetchSearchResults(params, () =>
    fetch(process.env.SEARCH_API_URL, {
      method:  "POST",
      body:    JSON.stringify(buildSearchQuery(params)),
      headers: new Headers({
        "Content-Type": "application/json",
        Accept:         "application/json"
      })
    })
  )

/** The latest Learn text search, whose response holds all of its matches. */
let latestTextSearch: { url: string; data: LearnSearchResponse } | null = null

/**
 * Searches MIT Learn's search API, returning results in the same shape as
 * `search`. A text search is requested once, and its filters, counts and later
 * pages all come from that response. Asking Learn again can give a different
 * order and number of results, which would repeat some courses and skip others.
 */
export const searchLearn = async (params: SearchQueryParams) => {
  const url = buildLearnSearchUrl(params)
  if (latestTextSearch?.url === url) {
    return learnResponseToSearchResults(latestTextSearch.data, params)
  }

  return fetchSearchResults(
    params,
    () =>
      fetch(url, {
        headers: new Headers({ Accept: "application/json" })
      }),
    (data: LearnSearchResponse) => {
      if (hasSearchText(params)) {
        latestTextSearch = { url, data }
      }
      return learnResponseToSearchResults(data, params)
    }
  )
}
