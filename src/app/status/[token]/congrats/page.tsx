import { notFound, redirect } from "next/navigation"
import type { Metadata } from "next"
import Link from "next/link"
import { CheckCircle2 } from "lucide-react"
import { DelegateModel } from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import { LogoLockup } from "@/components/Logo"
import { WhatsAppButton } from "@/components/WhatsAppButton"
import { CongratsActions } from "@/components/CongratsActions"
import { EVENT } from "@/lib/constants"

export const metadata: Metadata = {
  title: "You're confirmed",
}

/**
 * The landing point after a payment is confirmed. Deliberately not a redirect
 * straight into the counseling form: the delegate gets a clear "you're in"
 * moment and chooses to continue now or be emailed the link.
 */
export default async function CongratsPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params

  await connectDB()
  const delegate = await DelegateModel.findOne({ statusToken: token }).select(
    "fullName email lffId accommodationCode registrationStatus"
  )

  if (!delegate) {
    notFound()
  }

  if (delegate.registrationStatus !== "confirmed") {
    redirect(`/status/${token}`)
  }

  const firstName = delegate.fullName.split(" ")[0]

  return (
    <main className="flex-1 cms-canvas">
      <div className="border-b">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-4 px-6 py-4">
          <Link href="/">
            <LogoLockup width={32} />
          </Link>
          <Link href="/status" className="text-sm text-muted-foreground underline">
            My registration
          </Link>
        </div>
      </div>

      <div className="px-6 pt-12 pb-28">
        <div className="mx-auto w-full max-w-md space-y-6 text-center">
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-50">
            <CheckCircle2 className="size-8 text-emerald-600" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              Congratulations, {firstName}!
            </h1>
            <p className="text-sm text-muted-foreground">
              Your payment is confirmed and your place at the {EVENT.name} is secured. We can&rsquo;t
              wait to have you with us.
            </p>
          </div>

          <dl className="grid gap-3 rounded-xl border p-5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">LFF ID</dt>
              <dd className="font-mono font-semibold">{delegate.lffId ?? "—"}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Accommodation code</dt>
              <dd className="font-mono font-semibold">{delegate.accommodationCode ?? "—"}</dd>
            </div>
            <p className="border-t pt-3 text-xs text-muted-foreground">
              Bring both codes with you to {EVENT.venue}.
            </p>
          </dl>

          <div className="space-y-3 rounded-xl border p-5 text-left">
            <h2 className="text-sm font-semibold">One last step: counseling</h2>
            <p className="text-sm text-muted-foreground">
              The counseling form helps us pair you with someone who can walk with you through the
              retreat. It only takes a few minutes.
            </p>
            <CongratsActions token={token} email={delegate.email} />
          </div>
        </div>
      </div>

      <WhatsAppButton
        message={`Hello, I've paid for the ${EVENT.shortName} and need help with the counseling form.`}
      />
    </main>
  )
}
