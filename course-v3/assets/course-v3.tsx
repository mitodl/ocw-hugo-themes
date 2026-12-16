import "offcanvas-bootstrap/dist/js/bootstrap.offcanvas.js"
import "promise-polyfill/src/polyfill.js"
import "./css/course-v3.scss"
import { initDivToggle } from "./js/div_toggle"
import { initMITLearnHeader } from "./js/mit_learn_header"
import { initSupportLink } from "./js/support_link"
import { initDrawerMutualExclusion } from "./js/drawer_mutual_exclusion"
import {
  initCourseInfoExpander,
  initCourseDescriptionExpander
} from "./js/course_expander"
import { initImageGalleryLightbox } from "../../base-theme/assets/js/image_gallery_lightbox"
import {
  clearSolution,
  checkAnswer,
  showSolution
} from "./js/quiz_multiple_choice"
import { initMobileCourseMenuV3 } from "./js/mobile_course_menu_v3"
import { initTableRowspanBorders } from "./js/table_rowspan_borders"
import posthog from "posthog-js"
import { initPostHog } from "../../base-theme/assets/js/posthog"
import { QueryClientProvider } from "@tanstack/react-query"
import { makeQueryClient } from "../../base-theme/assets/js/clients"
import UserMenu from "../../base-theme/assets/js/components/UserMenu"
import { createRoot } from "react-dom/client"
import AddToUserListModal from "../../base-theme/assets/js/components/UserListModal"
import CreateUserListModal from "../../base-theme/assets/js/components/CreateUserListModal"
import { ThemeProvider } from "@mitodl/smoot-design"
import BookmarkButton from "../../base-theme/assets/js/components/BookmarkButton"
import { mountAskTim } from "./js/components/AskTim"

export interface OCWWindow extends Window {
  setReadableResourceId: (value: string) => void
  posthog: typeof posthog
}

declare let window: OCWWindow

// Not in the ready callback below: the lightbox only registers a delegated
// listener on document, so it can attach as soon as this deferred bundle runs.
// Waiting for DOMContentLoaded left a window in which a thumbnail click fell
// through to the image URL instead of opening the lightbox.
initImageGalleryLightbox()

$(function() {
  const posthogClient = initPostHog()
  window.posthog = posthogClient
  initMITLearnHeader()
  initSupportLink(posthogClient)
  initDrawerMutualExclusion()
  initCourseDescriptionExpander(document)
  initCourseInfoExpander(document)
  initDivToggle()
  clearSolution()
  checkAnswer()
  showSolution()
  initMobileCourseMenuV3()
  initTableRowspanBorders()
  const queryClient = makeQueryClient()
  mountAskTim(document.querySelector("#ask-tim-container"), posthogClient)
  const userMenuContainers = document.querySelectorAll(
    ".user-menu-container, .mit-learn-user-menu-container"
  )

  for (const userMenuContainer of Array.from(userMenuContainers)) {
    const root = createRoot(userMenuContainer)
    root.render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <UserMenu
            variant={
              (userMenuContainer as HTMLElement).dataset.variant === "mobile" ?
                "mobile" :
                "desktop"
            }
          />
        </ThemeProvider>
      </QueryClientProvider>
    )
  }
  const bookmarkButtonContainers = document.querySelectorAll(
    ".bookmark-button-container"
  )
  for (const bookmarkButton of Array.from(bookmarkButtonContainers)) {
    const resourceReadableId =
      (bookmarkButton as HTMLButtonElement).dataset.resourcereadableid || ""
    const root = createRoot(bookmarkButton)
    root.render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <BookmarkButton resourceReadableId={resourceReadableId} />
        </ThemeProvider>
      </QueryClientProvider>
    )
  }
  const userListModalContainer = document.querySelector(
    "#user-list-modal-container"
  )
  if (userListModalContainer) {
    const root = createRoot(userListModalContainer)
    root.render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AddToUserListModal />
        </ThemeProvider>
      </QueryClientProvider>
    )
  }
  const createUserListModalContainer = document.querySelector(
    "#create-user-list-modal-container"
  )
  if (createUserListModalContainer) {
    const root = createRoot(createUserListModalContainer)
    root.render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <CreateUserListModal />
        </ThemeProvider>
      </QueryClientProvider>
    )
  }
})
