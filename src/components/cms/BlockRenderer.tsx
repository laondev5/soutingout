import Link from "next/link"
import {
  ArrowRight,
  BedDouble,
  BookOpen,
  Check,
  Clock,
  Heart,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  Utensils,
  Wifi,
} from "lucide-react"
import { Countdown } from "@/components/cms/Countdown"
import { StickyCta } from "@/components/cms/StickyCta"
import { VideoEmbed } from "@/components/cms/VideoEmbed"
import { buttonVariants } from "@/components/ui/button"
import { EVENT, formatNaira, whatsappLink } from "@/lib/constants"
import { cn } from "@/lib/utils"
import { elementCss, normalizeElementStyle, safeStyleId, toneClass } from "@/lib/cms-style"
import type { Block } from "@/lib/cms-blocks"

export type PricingRow = {
  id: string
  name: string
  description: string
  pricePerPerson: number
  pricingMode: "per_person" | "flat"
  isFree: boolean
  bedsAvailable: number
}

export type RenderContext = {
  /** Rendered on a dark ground, so text colours flip. */
  onDark?: boolean
  /** Supplies the pricingTable widget; omit and that widget renders nothing. */
  pricing?: PricingRow[]
  /** The editor previews the page, so fixed and scroll-driven widgets stand still. */
  preview?: boolean
}

const ALIGN_CLASS: Record<string, string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
}

const JUSTIFY_CLASS: Record<string, string> = {
  left: "justify-start",
  center: "justify-center",
  right: "justify-end",
}

export function BlockRenderer({
  blocks,
  context = {},
  className,
  animate = true,
}: {
  blocks: Block[]
  context?: RenderContext
  className?: string
  /** The editor shows animated widgets in their finished state. */
  animate?: boolean
}) {
  const visible = blocks.filter((block) => block.visible !== false)

  if (visible.length === 0) return null

  // One <style> for the whole list rather than an inline style per element,
  // because the per-device rules are container queries and those cannot be
  // expressed in a style attribute.
  const css = visible
    .map((block) => elementCss(`.cms-b-${safeStyleId(block.id)}`, normalizeElementStyle(block.style)))
    .join("")

  // `contents` keeps this wrapper out of the section's flex or grid, so the
  // widgets themselves are what get laid out. The gap comes from the section.
  return (
    <div className={cn("contents", className)}>
      <style>{css}</style>
      {visible.map((block) => {
        const style = normalizeElementStyle(block.style)

        return (
          <div
            key={block.id}
            className={cn(`cms-b-${safeStyleId(block.id)}`, toneClass(style.textTone))}
            data-appear={animate && style.appear.animation !== "none" ? "out" : undefined}
          >
            <BlockView block={block} context={context} />
          </div>
        )
      })}
    </div>
  )
}

function BlockView({ block, context }: { block: Block; context: RenderContext }) {
  const p = block.props ?? {}
  const str = (key: string, fallback = "") => (typeof p[key] === "string" ? (p[key] as string) : fallback)
  const bool = (key: string, fallback = false) =>
    typeof p[key] === "boolean" ? (p[key] as boolean) : fallback
  const num = (key: string, fallback: number) =>
    typeof p[key] === "number" ? (p[key] as number) : fallback

  switch (block.type) {
    case "hero": {
      const facts = pairs(p.facts)
      const mediaType = str("mediaType", "video")
      const primaryHref = safeHref(str("primaryHref", "/register"))
      const secondaryHref = safeHref(str("secondaryHref", "/status"))
      const imageUrl = str("imageUrl")
      const caption = str("mediaCaption")
      // The video-led, stacked hero is the default. "split" keeps the older
      // copy-beside-video arrangement available from the widget settings.
      const centered = str("layout", "centered") !== "split"

      const media = (
        <>
          {mediaType === "video" ? (
            <VideoEmbed url={str("videoUrl")} title={str("heading")} className="shadow-2xl" />
          ) : mediaType === "image" && imageUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={imageUrl}
              alt={str("imageAlt")}
              className="aspect-video w-full rounded-2xl border border-white/10 object-cover shadow-2xl"
            />
          ) : (
            <div className="flex aspect-video w-full items-center justify-center rounded-2xl border border-white/10 bg-[radial-gradient(ellipse_at_top_left,#9a3412,#1c0e07_70%)]">
              <span className="text-center">
                <span className="block text-5xl font-semibold tracking-tight text-orange-100">
                  22–24
                </span>
                <span className="mt-1 block text-xs uppercase tracking-[0.2em] text-orange-300/70">
                  January 2027
                </span>
              </span>
            </div>
          )}

          {caption ? (
            <p className="mt-3 text-center text-xs text-orange-200/60">{caption}</p>
          ) : null}
        </>
      )

      if (centered) {
        // Full-bleed. Horizontally the band can measure the canvas directly;
        // vertically there is no container unit for the block axis, so it
        // cancels the section's own gutter variable instead.
        return (
          <section className="relative mx-[calc(50%_-_50cqw)] -mt-[var(--cms-pad-top,0px)] -mb-[var(--cms-pad-bottom,0px)] overflow-hidden bg-[#1a0e07] text-orange-50">
            <div aria-hidden className="landing-grid pointer-events-none absolute inset-0 opacity-60" />
            <div
              aria-hidden
              className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-orange-500/20 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -bottom-32 right-0 size-96 rounded-full bg-amber-400/10 blur-3xl"
            />

            <div className="relative w-full px-5 py-12 text-center sm:px-10 sm:py-16 lg:py-20">
              {str("eyebrow") ? (
                <p className="inline-flex items-center gap-2 rounded-full border border-orange-300/25 bg-orange-300/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-orange-200">
                  <span className="size-1.5 rounded-full bg-orange-400" />
                  {str("eyebrow")}
                </p>
              ) : null}

              <h1 className="mx-auto mt-6 max-w-5xl text-[2.5rem] font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
                {str("heading")}
              </h1>

              {str("subheading") ? (
                <p className="mx-auto mt-5 max-w-3xl text-base leading-relaxed text-orange-100/75 sm:text-lg">
                  <Inline text={str("subheading")} />
                </p>
              ) : null}

              {/* The call to action comes before the video: the promise sells the
                  click, the video is the proof for anyone who needs it. */}
              <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                {primaryHref && str("primaryLabel") ? (
                  <Action
                    href={primaryHref}
                    className="inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-orange-500 px-10 text-base font-semibold text-white shadow-lg shadow-orange-950/40 transition hover:bg-orange-400"
                  >
                    {str("primaryLabel")}
                    <ArrowRight className="size-5" />
                  </Action>
                ) : null}

                {secondaryHref && str("secondaryLabel") ? (
                  <Action
                    href={secondaryHref}
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-medium text-orange-200/80 underline-offset-4 transition hover:text-white hover:underline"
                  >
                    {str("secondaryLabel")}
                  </Action>
                ) : null}
              </div>

              {str("note") ? (
                <p className="mt-4 text-xs leading-relaxed text-orange-200/60">{str("note")}</p>
              ) : null}

              <div className="mt-10 w-full">{media}</div>

              {facts.length > 0 ? (
                <dl className="mt-10 grid grid-cols-1 gap-6 border-t border-white/10 pt-8 text-center sm:grid-cols-3">
                  {facts.map((fact, i) => (
                    <div key={i}>
                      <dt className="text-[10px] font-medium uppercase tracking-[0.14em] text-orange-300/60">
                        {fact.label}
                      </dt>
                      <dd className="mt-1.5 text-sm font-medium text-orange-50">{fact.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>
          </section>
        )
      }

      return (
        <section className="relative mx-[calc(50%_-_50cqw)] -mt-[var(--cms-pad-top,0px)] -mb-[var(--cms-pad-bottom,0px)] overflow-hidden bg-[#1a0e07] text-orange-50">
          <div aria-hidden className="landing-grid pointer-events-none absolute inset-0 opacity-60" />
          <div
            aria-hidden
            className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-orange-500/20 blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-32 right-0 size-96 rounded-full bg-amber-400/10 blur-3xl"
          />

          <div className="relative grid gap-10 p-6 sm:p-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:p-14">
            <div className="min-w-0">
              {str("eyebrow") ? (
                <p className="inline-flex items-center gap-2 rounded-full border border-orange-300/25 bg-orange-300/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-orange-200">
                  <span className="size-1.5 rounded-full bg-orange-400" />
                  {str("eyebrow")}
                </p>
              ) : null}

              <h1 className="mt-5 text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-[3.4rem]">
                {str("heading")}
              </h1>

              {str("subheading") ? (
                <p className="mt-5 max-w-xl text-base leading-relaxed text-orange-100/75 sm:text-lg">
                  <Inline text={str("subheading")} />
                </p>
              ) : null}

              <div className="mt-8 flex flex-wrap items-center gap-3">
                {primaryHref && str("primaryLabel") ? (
                  <Action
                    href={primaryHref}
                    className="inline-flex h-12 items-center gap-2 rounded-xl bg-orange-500 px-6 text-sm font-semibold text-white shadow-lg shadow-orange-950/40 transition hover:bg-orange-400"
                  >
                    {str("primaryLabel")}
                    <ArrowRight className="size-4" />
                  </Action>
                ) : null}

                {secondaryHref && str("secondaryLabel") ? (
                  <Action
                    href={secondaryHref}
                    className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-6 text-sm font-semibold text-white transition hover:bg-white/10"
                  >
                    {str("secondaryLabel")}
                  </Action>
                ) : null}
              </div>

              {str("note") ? (
                <p className="mt-4 text-xs leading-relaxed text-orange-200/60">{str("note")}</p>
              ) : null}

              {facts.length > 0 ? (
                <dl className="mt-9 grid grid-cols-1 gap-4 border-t border-white/10 pt-6 sm:grid-cols-3">
                  {facts.map((fact, i) => (
                    <div key={i}>
                      <dt className="text-[10px] font-medium uppercase tracking-[0.14em] text-orange-300/60">
                        {fact.label}
                      </dt>
                      <dd className="mt-1.5 text-sm font-medium text-orange-50">{fact.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>

            <div className="min-w-0">{media}</div>
          </div>
        </section>
      )
    }

    case "heading": {
      const level = str("level", "h2")
      const align = ALIGN_CLASS[str("align", "left")] ?? "text-left"
      const sizes: Record<string, string> = {
        h1: "text-3xl sm:text-4xl font-semibold tracking-tight",
        h2: "text-2xl font-semibold tracking-tight",
        h3: "text-lg font-semibold",
        h4: "text-sm font-semibold",
      }
      const Tag = (["h1", "h2", "h3", "h4"].includes(level) ? level : "h2") as "h1"

      return <Tag className={cn(sizes[level] ?? sizes.h2, align)}>{str("text")}</Tag>
    }

    case "paragraph": {
      const sizes: Record<string, string> = { sm: "text-sm", base: "text-base", lg: "text-lg" }
      return (
        <p
          className={cn(
            sizes[str("size", "base")] ?? "text-base",
            ALIGN_CLASS[str("align", "left")] ?? "text-left",
            "leading-relaxed",
            bool("muted") && (context.onDark ? "opacity-80" : "text-muted-foreground")
          )}
        >
          <Inline text={str("text")} />
        </p>
      )
    }

    case "list": {
      const items = Array.isArray(p.items) ? (p.items as string[]) : []
      const Tag = bool("ordered") ? "ol" : "ul"

      return (
        <Tag
          className={cn(
            "space-y-1.5 text-sm leading-relaxed",
            bool("ordered") ? "list-decimal" : "list-disc",
            "pl-5",
            context.onDark ? "opacity-90" : "text-muted-foreground"
          )}
        >
          {items.map((item, i) => (
            <li key={i}>
              <Inline text={item} />
            </li>
          ))}
        </Tag>
      )
    }

    case "notice": {
      const tones: Record<string, string> = {
        info: "border-orange-200 bg-orange-50 text-orange-900 dark:border-orange-900 dark:bg-orange-950/50 dark:text-orange-100",
        warning:
          "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-100",
        danger:
          "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-100",
        neutral: "border-border bg-muted/50 text-foreground",
      }

      return (
        <div className={cn("rounded-lg border p-4 text-sm leading-relaxed", tones[str("tone", "info")] ?? tones.info)}>
          <Inline text={str("text")} />
        </div>
      )
    }

    case "image": {
      const url = str("url")
      if (!url) return null

      return (
        <figure className="space-y-2">
          {/* Cloudinary URLs are remote and arbitrary, so a plain img avoids
              having to allow-list hosts in next.config. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={str("alt")}
            className={cn("w-full object-cover", bool("rounded", true) && "rounded-xl")}
          />
          {str("caption") ? (
            <figcaption className="text-xs text-muted-foreground">{str("caption")}</figcaption>
          ) : null}
        </figure>
      )
    }

    case "button": {
      const href = str("href", "/register")
      const external = /^https?:\/\//.test(href)
      const classes = buttonVariants({
        variant: (str("variant", "default") as "default" | "outline" | "ghost") ?? "default",
      })

      return (
        <div className={cn("flex", JUSTIFY_CLASS[str("align", "left")] ?? "justify-start")}>
          {external ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className={classes}>
              {str("label", "Click here")}
            </a>
          ) : (
            <Link href={href} className={classes}>
              {str("label", "Click here")}
            </Link>
          )}
        </div>
      )
    }

    case "factGrid": {
      const items = pairs(p.items)
      const columns = Math.min(4, Math.max(1, num("columns", 3)))
      const cols: Record<number, string> = {
        1: "sm:grid-cols-1",
        2: "sm:grid-cols-2",
        3: "sm:grid-cols-3",
        4: "sm:grid-cols-2 lg:grid-cols-4",
      }

      return (
        <dl className={cn("grid grid-cols-1 gap-3", cols[columns])}>
          {items.map((item, i) => (
            <div
              key={i}
              className={cn(
                "rounded-lg border p-4",
                context.onDark ? "border-orange-900 bg-orange-950/60" : "bg-card"
              )}
            >
              <dt
                className={cn(
                  "text-xs uppercase tracking-wider",
                  context.onDark ? "text-orange-200/70" : "text-muted-foreground"
                )}
              >
                {item.label}
              </dt>
              <dd className="mt-2 text-sm font-medium">{item.value}</dd>
            </div>
          ))}
        </dl>
      )
    }

    case "pricingCards": {
      const rows = (context.pricing ?? []).filter(
        (row) => bool("showSoldOut", true) || row.bedsAvailable > 0
      )
      if (rows.length === 0) return null

      const lowest = Math.min(
        ...rows.filter((row) => !row.isFree).map((row) => row.pricePerPerson)
      )
      const ctaHref = safeHref(str("ctaHref", "/register"))
      const showDescription = bool("showDescription", true)

      return (
        <div>
          {str("heading") ? (
            <h2 className="text-center text-3xl font-semibold tracking-tight sm:text-4xl">
              {str("heading")}
            </h2>
          ) : null}

          {str("intro") ? (
            <p className="mx-auto mt-4 max-w-2xl text-center text-base leading-relaxed text-muted-foreground">
              <Inline text={str("intro")} />
            </p>
          ) : null}

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((row, index) => {
              // Only the first cheapest tier gets the badge; two tiers often
              // share the same price and two badges would look like an error.
              const featured =
                !row.isFree &&
                row.pricePerPerson === lowest &&
                rows.findIndex((candidate) => !candidate.isFree && candidate.pricePerPerson === lowest) ===
                  index

              return (
                <article
                  key={row.id}
                  className={cn(
                    "relative flex flex-col rounded-2xl border bg-card p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md",
                    featured && "border-primary ring-1 ring-primary/20"
                  )}
                >
                  {featured ? (
                    <span className="absolute -top-3 left-5 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-foreground">
                      Most affordable
                    </span>
                  ) : null}

                  <h3 className="text-base font-semibold">{row.name}</h3>

                  {showDescription && row.description ? (
                    <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">
                      {row.description}
                    </p>
                  ) : (
                    <div className="flex-1" />
                  )}

                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="text-2xl font-semibold tracking-tight tabular-nums">
                      {row.isFree ? "Free" : formatNaira(row.pricePerPerson)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {row.pricingMode === "flat" ? "per unit" : "per person"}
                    </span>
                  </div>

                  <p
                    className={cn(
                      "mt-1.5 text-xs",
                      row.bedsAvailable === 0
                        ? "font-medium text-destructive"
                        : "text-muted-foreground"
                    )}
                  >
                    {row.bedsAvailable === 0
                      ? "Fully booked"
                      : `${row.bedsAvailable} bed${row.bedsAvailable === 1 ? "" : "s"} available`}
                  </p>

                  {ctaHref ? (
                    <Action
                      href={ctaHref}
                      className={cn(
                        "mt-5 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold transition",
                        featured
                          ? "bg-primary text-primary-foreground hover:bg-primary/90"
                          : "border bg-background hover:bg-muted"
                      )}
                    >
                      Choose this option
                    </Action>
                  ) : null}
                </article>
              )
            })}
          </div>

          {str("note") ? (
            <p className="mx-auto mt-6 max-w-2xl text-center text-xs leading-relaxed text-muted-foreground">
              <Inline text={str("note")} />
            </p>
          ) : null}

          {ctaHref && str("ctaLabel") ? (
            <div className="mt-8 flex justify-center">
              <Action
                href={ctaHref}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-primary px-6 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
              >
                {str("ctaLabel")}
                <ArrowRight className="size-4" />
              </Action>
            </div>
          ) : null}
        </div>
      )
    }

    case "pricingTable": {
      const rows = (context.pricing ?? []).filter(
        (row) => bool("showSoldOut", true) || row.bedsAvailable > 0
      )
      if (rows.length === 0) return null

      return (
        <ul className="divide-y rounded-xl border">
          {rows.map((row) => (
            <li key={row.id} className="flex items-start justify-between gap-4 p-4">
              <div className="min-w-0">
                <p className="text-sm font-medium">{row.name}</p>
                {bool("showDescription", true) && row.description ? (
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {row.description}
                  </p>
                ) : null}
                {row.bedsAvailable === 0 ? (
                  <p className="mt-1 text-xs font-medium text-destructive">Fully booked</p>
                ) : null}
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold tabular-nums">
                  {row.isFree ? "Free" : formatNaira(row.pricePerPerson)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {row.pricingMode === "flat" ? "per unit" : "per person"}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )
    }

    case "video": {
      const url = str("url")
      if (!url.trim()) return null

      return (
        <figure className="space-y-2">
          <VideoEmbed url={url} title={str("title", "Video")} />
          {str("caption") ? (
            <figcaption className="text-center text-xs text-muted-foreground">
              {str("caption")}
            </figcaption>
          ) : null}
        </figure>
      )
    }

    case "faq": {
      const items = pairs(p.items)

      return (
        <div className="mx-auto max-w-3xl overflow-hidden rounded-2xl border bg-card shadow-sm">
          {items.map((item, i) => (
            <details key={i} className="group border-b last:border-b-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium [&::-webkit-details-marker]:hidden">
                {item.label}
                <Plus className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-45" />
              </summary>
              <p className="px-5 pb-5 text-sm leading-relaxed text-muted-foreground">
                <Inline text={item.value} />
              </p>
            </details>
          ))}
        </div>
      )
    }

    case "divider":
      return <hr className="border-border" />

    case "spacer":
      return <div style={{ height: Math.min(200, Math.max(4, num("height", 24))) }} />

    case "cta": {
      const align = str("align", "center")
      const primaryHref = safeHref(str("href", "/register"))
      const secondaryHref = safeHref(str("secondaryHref"))
      const justify = JUSTIFY_CLASS[align] ?? "justify-center"

      return (
        <div
          className={cn(
            "relative overflow-hidden rounded-3xl px-6 py-12 text-white shadow-xl sm:px-12",
            ALIGN_CLASS[align] ?? "text-center"
          )}
          style={{
            backgroundImage:
              "linear-gradient(135deg, #f97316 0%, #c2410c 55%, #7c2d12 100%)",
          }}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-white/10 blur-2xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-24 -left-16 size-72 rounded-full bg-amber-300/10 blur-3xl"
          />

          {str("heading") ? (
            <h2 className="relative text-3xl font-semibold tracking-tight sm:text-4xl">
              {str("heading")}
            </h2>
          ) : null}

          {str("text") ? (
            <p
              className={cn(
                "relative mt-4 max-w-xl text-base leading-relaxed text-white/85",
                align === "center" && "mx-auto"
              )}
            >
              <Inline text={str("text")} />
            </p>
          ) : null}

          <div className={cn("relative mt-8 flex flex-wrap gap-3", justify)}>
            {primaryHref && str("label") ? (
              <Action
                href={primaryHref}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 text-sm font-semibold text-orange-700 shadow-lg transition hover:bg-orange-50"
              >
                {str("label")}
                <ArrowRight className="size-4" />
              </Action>
            ) : null}

            {secondaryHref && str("secondaryLabel") ? (
              <Action
                href={secondaryHref}
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/30 bg-white/5 px-6 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                {str("secondaryLabel")}
              </Action>
            ) : null}
          </div>

          {str("note") ? (
            <p className="relative mt-5 text-xs text-white/70">{str("note")}</p>
          ) : null}
        </div>
      )
    }

    case "imageText": {
      const url = str("url")
      const onRight = str("imageSide", "left") === "right"

      return (
        <div
          className={cn(
            "flex flex-col gap-6 sm:flex-row sm:items-center",
            onRight && "sm:flex-row-reverse"
          )}
        >
          {url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={url}
              alt={str("alt")}
              className={cn(
                "w-full object-cover sm:w-1/2",
                bool("rounded", true) && "rounded-xl"
              )}
            />
          ) : null}
          <div className={cn("min-w-0", url && "sm:w-1/2")}>
            {str("heading") ? (
              <h3 className="text-lg font-semibold tracking-tight">{str("heading")}</h3>
            ) : null}
            {str("text") ? (
              <p className="mt-2 text-sm leading-relaxed">
                <Inline text={str("text")} />
              </p>
            ) : null}
          </div>
        </div>
      )
    }

    case "card": {
      const url = str("url")
      const href = safeHref(str("href"))

      return (
        <div className="overflow-hidden rounded-xl border">
          {url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={url} alt={str("alt")} className="h-44 w-full object-cover" />
          ) : null}
          <div className="p-4">
            <h3 className="text-base font-semibold">{str("heading")}</h3>
            {str("text") ? (
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                <Inline text={str("text")} />
              </p>
            ) : null}
            {str("label") && href ? (
              <Link
                href={href}
                className="mt-3 inline-block text-sm font-medium underline underline-offset-2"
              >
                {str("label")}
              </Link>
            ) : null}
          </div>
        </div>
      )
    }

    case "stat": {
      const align = str("align", "center")
      return (
        <div className={ALIGN_CLASS[align] ?? "text-center"}>
          <p className="text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">
            {str("value")}
          </p>
          <p className="mt-2 text-sm font-medium">{str("label")}</p>
          {str("caption") ? (
            <p className="mt-1 text-xs text-muted-foreground">{str("caption")}</p>
          ) : null}
        </div>
      )
    }

    case "quote": {
      const url = str("url")
      const rating = Math.min(5, Math.max(0, num("rating", 0)))
      const author = str("author")

      return (
        <figure className="flex h-full flex-col rounded-2xl border bg-card p-6 shadow-sm">
          {rating > 0 ? (
            <div className="flex gap-0.5 text-amber-500" aria-label={`${rating} out of 5 stars`}>
              {Array.from({ length: rating }).map((_, i) => (
                <Star key={i} className="size-4 fill-current" />
              ))}
            </div>
          ) : null}

          <blockquote className="mt-4 flex-1 text-base leading-relaxed">
            &ldquo;{str("text")}&rdquo;
          </blockquote>

          <figcaption className="mt-6 flex items-center gap-3">
            {url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={url} alt="" className="size-10 rounded-full object-cover" />
            ) : (
              <span className="flex size-10 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
                {initials(author)}
              </span>
            )}
            <span className="text-sm">
              <span className="block font-medium">{author}</span>
              {str("role") ? (
                <span className="block text-xs text-muted-foreground">{str("role")}</span>
              ) : null}
            </span>
          </figcaption>
        </figure>
      )
    }

    case "testimonials": {
      const items = pairs(p.items)
      const rating = Math.min(5, Math.max(0, num("rating", 0)))
      if (items.length === 0) return null

      return (
        <div>
          {str("heading") ? (
            <h2 className="text-center text-3xl font-semibold tracking-tight sm:text-4xl">
              {str("heading")}
            </h2>
          ) : null}

          {str("intro") ? (
            <p className="mx-auto mt-4 max-w-2xl text-center text-base leading-relaxed text-muted-foreground">
              <Inline text={str("intro")} />
            </p>
          ) : null}

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item, i) => (
              <figure key={i} className="flex h-full flex-col rounded-2xl border bg-card p-6 shadow-sm">
                {rating > 0 ? (
                  <div className="flex gap-0.5 text-amber-500" aria-label={`${rating} out of 5 stars`}>
                    {Array.from({ length: rating }).map((_, star) => (
                      <Star key={star} className="size-4 fill-current" />
                    ))}
                  </div>
                ) : null}

                <blockquote className="mt-4 flex-1 text-sm leading-relaxed text-foreground/90">
                  &ldquo;{item.value}&rdquo;
                </blockquote>

                <figcaption className="mt-6 flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
                    {initials(item.label)}
                  </span>
                  <span className="text-sm font-medium">{item.label}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      )
    }

    case "feature": {
      const Icon = FEATURE_ICONS[str("icon", "Star")] ?? Star
      return (
        <div className="flex gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">{str("heading")}</h3>
            {str("text") ? (
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                <Inline text={str("text")} />
              </p>
            ) : null}
          </div>
        </div>
      )
    }

    case "featureGrid": {
      const items = Array.isArray(p.items) ? (p.items as unknown[]).map(String).filter(Boolean) : []
      const columns = Math.min(3, Math.max(1, num("columns", 3)))
      if (items.length === 0) return null

      return (
        <div>
          {str("heading") ? (
            <h2 className="text-center text-3xl font-semibold tracking-tight sm:text-4xl">
              {str("heading")}
            </h2>
          ) : null}

          {str("intro") ? (
            <p className="mx-auto mt-4 max-w-2xl text-center text-base leading-relaxed text-muted-foreground">
              <Inline text={str("intro")} />
            </p>
          ) : null}

          <ul
            className={cn(
              "mt-10 grid gap-4",
              columns === 1
                ? "mx-auto max-w-2xl"
                : columns === 2
                  ? "sm:grid-cols-2"
                  : "sm:grid-cols-2 lg:grid-cols-3"
            )}
          >
            {items.map((item, i) => (
              <li
                key={i}
                className="flex gap-3 rounded-2xl border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                  <Check className="size-4.5" />
                </span>
                <p className="text-sm leading-relaxed text-foreground/90">
                  <Inline text={item} />
                </p>
              </li>
            ))}
          </ul>
        </div>
      )
    }

    case "gallery": {
      const images = imageList(p.images)
      if (images.length === 0) return null

      const columns = Math.min(5, Math.max(1, num("columns", 3)))

      return (
        <div
          className="grid gap-3"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {images.map((image, i) => (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              key={i}
              src={image.url}
              alt={image.alt}
              className={cn(
                "aspect-4/3 w-full object-cover",
                bool("rounded", true) && "rounded-lg"
              )}
            />
          ))}
        </div>
      )
    }

    case "countdown":
      return (
        <Countdown
          target={str("target", EVENT.startsOn)}
          heading={str("heading")}
          align={str("align", "center")}
        />
      )

    case "bankDetails":
      return (
        <div className="rounded-xl border p-5">
          {str("heading") ? (
            <h3 className="text-base font-semibold">{str("heading")}</h3>
          ) : null}
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Account name</dt>
              <dd className="text-right font-medium">{EVENT.bank.accountName}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Account number</dt>
              <dd className="text-right font-mono font-medium tabular-nums">
                {EVENT.bank.accountNumber}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Bank</dt>
              <dd className="text-right font-medium">{EVENT.bank.bankName}</dd>
            </div>
          </dl>
          {str("note") ? (
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              <Inline text={str("note")} />
            </p>
          ) : null}
        </div>
      )

    case "steps": {
      const items = pairs(p.items)
      return (
        <ol className="space-y-3">
          {items.map((item, i) => (
            <li
              key={i}
              className="flex gap-4 rounded-2xl border bg-card p-5 shadow-sm"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground tabular-nums">
                {i + 1}
              </span>
              <div className="min-w-0 pt-0.5">
                <p className="text-sm font-semibold">{item.label}</p>
                {item.value ? (
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    <Inline text={item.value} />
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )
    }

    case "table": {
      const items = pairs(p.items)
      if (items.length === 0) return null

      return (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            {str("caption") ? (
              <caption className="px-4 pt-3 text-left text-xs text-muted-foreground">
                {str("caption")}
              </caption>
            ) : null}
            <tbody className="divide-y">
              {items.map((item, i) => (
                <tr key={i}>
                  <th scope="row" className="px-4 py-2.5 text-left font-medium">
                    {item.label}
                  </th>
                  <td className="px-4 py-2.5 text-right text-muted-foreground">{item.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }

    case "contact": {
      const align = str("align", "left")
      const phone = str("phone").replace(/[^\d+]/g, "")
      const email = str("email").trim()

      return (
        <div>
          {str("heading") ? (
            <h3 className={cn("text-base font-semibold", ALIGN_CLASS[align])}>{str("heading")}</h3>
          ) : null}
          <div className={cn("mt-3 flex flex-wrap gap-2", JUSTIFY_CLASS[align] ?? "justify-start")}>
            {phone ? (
              <a href={`tel:${phone}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <Phone className="size-4" /> Call
              </a>
            ) : null}
            {bool("whatsapp", true) ? (
              <a
                href={whatsappLink()}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <MessageCircle className="size-4" /> WhatsApp
              </a>
            ) : null}
            {email ? (
              <a
                href={`mailto:${email}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Mail className="size-4" /> Email
              </a>
            ) : null}
          </div>
        </div>
      )
    }

    case "map": {
      const query = str("query", EVENT.venue).trim()
      if (!query) return null

      const height = Math.min(800, Math.max(160, num("height", 320)))

      return (
        <figure>
          <div className="overflow-hidden rounded-xl border" style={{ height }}>
            <iframe
              // The `output=embed` form needs no API key and takes only a
              // search term, so nothing user-written reaches a script context.
              src={`https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed`}
              title={`Map of ${query}`}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="size-full border-0"
            />
          </div>
          {str("caption") ? (
            <figcaption className="mt-2 text-xs text-muted-foreground">{str("caption")}</figcaption>
          ) : null}
        </figure>
      )
    }

    case "stickyCta":
      return (
        <StickyCta
          text={str("text")}
          label={str("label", "Register now")}
          href={str("href", "/register")}
          secondaryLabel={str("secondaryLabel") || undefined}
          secondaryHref={str("secondaryHref") || undefined}
          showAfter={num("showAfter", 600)}
          preview={context.preview}
        />
      )

    default:
      return null
  }
}

/** The icon set the Feature widget offers, keyed by the name stored in props. */
const FEATURE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Star,
  Heart,
  Check,
  Sparkles,
  BookOpen,
  Users,
  MapPin,
  Clock,
  BedDouble,
  Utensils,
  Wifi,
  ShieldCheck,
}

/** Only site-relative and http(s) links survive; anything else is dropped. */
function safeHref(value: string): string | null {
  const href = value.trim()
  if (!href) return null
  return /^(https?:\/\/|\/)/.test(href) ? href : null
}

function imageList(value: unknown): { url: string; alt: string }[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => {
      if (typeof item === "string") return { url: item, alt: "" }
      const entry = (item ?? {}) as { url?: unknown; alt?: unknown }
      return { url: String(entry.url ?? ""), alt: String(entry.alt ?? "") }
    })
    .filter((image) => image.url.length > 0)
}

function pairs(value: unknown): { label: string; value: string }[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is { label: string; value: string } => Boolean(item) && typeof item === "object")
    .map((item) => ({ label: String(item.label ?? ""), value: String(item.value ?? "") }))
}

/**
 * A deliberately tiny subset of Markdown — bold, italic and links — rendered
 * as React elements rather than `dangerouslySetInnerHTML`. Editors get light
 * formatting without the CMS becoming an HTML injection point.
 */
function Inline({ text }: { text: string }) {
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g
  const parts = text.split(pattern).filter(Boolean)

  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          return <strong key={i}>{part.slice(2, -2)}</strong>
        }

        if (part.startsWith("*") && part.endsWith("*")) {
          return <em key={i}>{part.slice(1, -1)}</em>
        }

        const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
        if (link) {
          const href = link[2]
          // Only http(s) and site-relative links; anything else (javascript:,
          // data:) is rendered as plain text.
          if (!/^(https?:\/\/|\/)/.test(href)) return <span key={i}>{link[1]}</span>

          return (
            <a
              key={i}
              href={href}
              className="underline underline-offset-2"
              {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            >
              {link[1]}
            </a>
          )
        }

        return <span key={i}>{part}</span>
      })}
    </>
  )
}

/** Two letters for an avatar, from the first two words of a name. */
function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "★"
  )
}

/** A link that stays in the app for site paths and opens a new tab otherwise. */
function Action({
  href,
  className,
  children,
}: {
  href: string
  className?: string
  children: React.ReactNode
}) {
  return /^https?:\/\//.test(href) ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  )
}
