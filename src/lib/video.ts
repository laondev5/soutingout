/**
 * Video links, normalised for embedding.
 *
 * Client-safe: both the server renderer and the client-side video facade read
 * from here, so the rules for what counts as a link live in one place.
 */

export function youtubeId(raw: string): string | null {
  const match = raw.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/
  )
  return match?.[1] ?? null
}

export function vimeoId(raw: string): string | null {
  const match = raw.match(/vimeo\.com\/(?:video\/)?(\d+)/)
  return match?.[1] ?? null
}

/** A normal watch/short link turned into the form an iframe accepts. */
export function embedUrl(raw: string): string | null {
  const value = raw.trim()
  if (!value) return null

  const youtube = youtubeId(value)
  if (youtube) return `https://www.youtube.com/embed/${youtube}`

  const vimeo = vimeoId(value)
  if (vimeo) return `https://player.vimeo.com/video/${vimeo}`

  return null
}

/** YouTube serves a predictable poster, so the page can show it before load. */
export function thumbnailUrl(raw: string): string | null {
  const youtube = youtubeId(raw)
  return youtube ? `https://i.ytimg.com/vi/${youtube}/hqdefault.jpg` : null
}
