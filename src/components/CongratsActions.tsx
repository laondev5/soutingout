"use client"

import { useState, useTransition } from "react"
import { CheckCircle2, Loader2, Mail } from "lucide-react"
import { toast } from "sonner"
import { Button, buttonVariants } from "@/components/ui/button"
import { COUNSELING_FORM_URL } from "@/lib/constants"
import { emailCounsellingLink } from "@/actions/counselling.actions"

export function CongratsActions({ token, email }: { token: string; email: string }) {
  const [pending, startTransition] = useTransition()
  const [sentTo, setSentTo] = useState<string | null>(null)

  function sendLater() {
    startTransition(async () => {
      const result = await emailCounsellingLink(token)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setSentTo(result.email)
      toast.success("Your counseling link is on its way.")
    })
  }

  return (
    <div className="space-y-3">
      <a
        href={COUNSELING_FORM_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonVariants({ className: "w-full" })}
      >
        Continue to the counseling form
      </a>

      {sentTo ? (
        <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          <span>
            Sent to <strong>{sentTo}</strong>. Open it whenever you&rsquo;re ready — the link
            doesn&rsquo;t expire.
          </span>
        </p>
      ) : (
        <Button variant="outline" onClick={sendLater} disabled={pending} className="w-full">
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
          I&rsquo;ll do it later — email me the link
        </Button>
      )}

      <p className="text-center text-xs text-muted-foreground">
        We&rsquo;ll send it to {email}. You can also come back to this page any time.
      </p>
    </div>
  )
}
