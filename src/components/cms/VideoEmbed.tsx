"use client"

import { useState } from "react"
import { ExternalLink, Play } from "lucide-react"
import { embedUrl, thumbnailUrl } from "@/lib/video"
import { cn } from "@/lib/utils"

/**
 * A video that does not load YouTube/Vimeo until it is asked to.
 *
 * The poster and the play button arrive in the server HTML, so the page stays
 * fast and the reader still sees a real preview. Clicking swaps in the iframe.
 */
export function VideoEmbed({
  url,
  title,
  className,
  playLabel = "Play video",
}: {
  url: string
  title: string
  className?: string
  playLabel?: string
}) {
  const [playing, setPlaying] = useState(false)

  const embed = embedUrl(url)
  const poster = thumbnailUrl(url)

  // A link we cannot embed still deserves to work — it becomes a plain link
  // rather than silently disappearing from the page.
  if (!embed) {
    if (!/^https?:\/\//i.test(url.trim())) return null

    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          "flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 text-sm font-medium transition hover:bg-muted",
          className
        )}
      >
        {title || "Watch the video"}
        <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
      </a>
    )
  }

  if (playing) {
    const separator = embed.includes("?") ? "&" : "?"

    return (
      <div
        className={cn(
          "aspect-video w-full overflow-hidden rounded-2xl border bg-black",
          className
        )}
      >
        <iframe
          src={`${embed}${separator}autoplay=1&rel=0`}
          title={title || "Video"}
          className="size-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      aria-label={`${playLabel}: ${title || "video"}`}
      className={cn(
        "group relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-black text-white",
        className
      )}
    >
      {poster ? (
        /* The poster is a remote YouTube URL, so a plain img avoids an
           allow-list in next.config. */
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={poster}
          alt=""
          className="size-full object-cover opacity-80 transition duration-300 group-hover:scale-[1.02] group-hover:opacity-100"
        />
      ) : (
        <span className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,#9a3412,#1c0e07_70%)]" />
      )}

      <span className="absolute inset-0 grid place-items-center bg-black/20 transition group-hover:bg-black/30">
        <span className="flex size-16 items-center justify-center rounded-full bg-white/95 text-orange-700 shadow-xl transition duration-200 group-hover:scale-105">
          <Play className="ml-1 size-7 fill-current" />
        </span>
      </span>
    </button>
  )
}
