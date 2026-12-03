import { LearningResourceType } from "@mitodl/course-search-utils"
import { LearningResource } from "../LearningResources"
import { CAROUSEL_IMG_HEIGHT } from "../lib/constants"
import { getCoverImageUrl } from "../lib/search"
import videoPlayOverlay from "../../../../base-theme/assets/images/video_play_overlay.png"
import mobileVideoThumbnail from "../../../../base-theme/assets/images/mobile_video_thumbnail.png"

interface Props {
  object: LearningResource
}

export default function CoverImage({ object }: Props) {
  let className
  let altText = ""

  if (object.object_type !== LearningResourceType.ResourceFile) {
    className = "cover-image"
  } else if (
    [object.object_type, object.content_type].includes(
      LearningResourceType.Video
    )
  ) {
    className = "cover-image-video"
    altText = "video"
  } else {
    className = "cover-image-resource"
    altText = object.content_type ? object.content_type : ""
  }

  return (
    <div className={className} data-testid="cover-image">
      {[object.object_type, object.content_type].includes(
        LearningResourceType.Video
      ) ? (
          <a href={object.url ?? ""}>
            <img
              src={getCoverImageUrl(object)}
              height={CAROUSEL_IMG_HEIGHT}
              alt={altText}
            />
            <img src={videoPlayOverlay} className="video-play-icon" alt="" />
            <img
              src={mobileVideoThumbnail}
              className="mobile-video-icon"
              alt={altText}
            />
          </a>
        ) : (
          <a href={object.url ?? ""}>
            <img
              src={getCoverImageUrl(object)}
              height={CAROUSEL_IMG_HEIGHT}
              alt={altText}
            />
          </a>
        )}
    </div>
  )
}
