"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { cn } from "@/lib/utils"

function safeHref(value: string) {
  const href = value.trim()
  return /^(https?:\/\/|\/)/.test(href) ? href : null
}

/**
 * The bar that follows the reader down the page.
 *
 * It waits until the hero is behind them, and steps out again near the footer
 * so it never covers the last thing on the page. The editor renders the same
 * content as a static card instead, because a fixed bar over the dashboard
 * would be in the way.
 */
export function StickyCta({
  text,
  label,
  href,
  secondaryLabel,
  secondaryHref,
  showAfter = 600,
  preview = false,
}: {
  text: string
  label: string
  href: string
  secondaryLabel?: string
  secondaryHref?: string
  showAfter?: number
  preview?: boolean
}) {
  const [visible, setVisible] = useState(false)

  const primary = safeHref(href) ?? "/register"
  const secondary = secondaryHref ? safeHref(secondaryHref) : null

  useEffect(() => {
    if (preview) return

    function onScroll() {
      const nearBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 160
      setVisible(window.scrollY > showAfter && !nearBottom)
    }

    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onScroll)

    return () => {
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onScroll)
    }
  }, [preview, showAfter])

  if (preview) {
    return (
      <div className="rounded-xl border border-dashed bg-muted/40 p-4">
        <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
          Sticky bar — appears after scrolling
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="min-w-0 flex-1 text-sm font-medium">{text}</span>
          <span className="rounded-lg border px-3 py-1.5 text-xs font-medium">
            {secondaryLabel || "Secondary"}
          </span>
          <span className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
            {label}
          </span>
        </div>
      </div>
    )
  }

  if (!visible) return null

  return (
    <div className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-2xl rounded-2xl border bg-background/95 p-2.5 shadow-2xl shadow-black/10 backdrop-blur sm:inset-x-6 sm:bottom-5">
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 pl-1 text-sm font-medium">{text}</p>

        {secondaryLabel && secondary ? (
          <Link
            href={secondary}
            className="hidden shrink-0 rounded-xl border px-3.5 py-2 text-sm font-medium transition hover:bg-muted sm:inline-flex"
          >
            {secondaryLabel}
          </Link>
        ) : null}

        <Link
          href={primary}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
          )}
        >
          {label}
          <ArrowRight className="size-4" />
        </Link>
      </div>
    </div>
  )
}
