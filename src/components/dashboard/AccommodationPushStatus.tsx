"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { retryDelegateAccommodationPush } from "@/actions/accommodation-integration.actions"

export function AccommodationPushStatus({
  delegateId,
  code,
  status,
  error,
}: {
  delegateId: string
  code: string | null
  status: string | null
  error: string | null
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [lastError, setLastError] = useState(error)

  function retry() {
    startTransition(async () => {
      const result = await retryDelegateAccommodationPush(delegateId)
      if (!result.ok) {
        setLastError(result.error)
        toast.error(result.error)
        return
      }
      setLastError(null)
      toast.success(`Booking ${result.code} created on LFF Accommodation.`)
      router.refresh()
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">LFF Accommodation</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {code ? (
          <>
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-medium">{code}</span>
              <Badge variant="outline">{status ?? "active"}</Badge>
            </p>
            <p className="text-muted-foreground">
              Booking mirrored to the accommodation dashboard.
            </p>
          </>
        ) : lastError ? (
          <>
            <p className="text-destructive">{lastError}</p>
            <Button size="sm" variant="outline" onClick={retry} disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              Retry push
            </Button>
          </>
        ) : (
          <>
            <p className="text-muted-foreground">
              No booking on LFF Accommodation yet. It is created automatically once payment is
              confirmed.
            </p>
            <Button size="sm" variant="outline" onClick={retry} disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              Push now
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  )
}
