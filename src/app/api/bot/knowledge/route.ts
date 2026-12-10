import crypto from "crypto"
import { NextResponse } from "next/server"
import { getBotSettings, getKnowledge } from "@/lib/whatsapp"

export const dynamic = "force-dynamic"

/**
 * The WhatsApp bot service pulls its knowledge from here. It sends the shared
 * token as a bearer header; the endpoint refuses to serve without one.
 */
export async function GET(request: Request) {
  const expected = process.env.BOT_KNOWLEDGE_TOKEN
  if (!expected) {
    return NextResponse.json(
      { ok: false, error: "BOT_KNOWLEDGE_TOKEN is not set on this deployment." },
      { status: 503 }
    )
  }

  const header = request.headers.get("authorization") ?? ""
  const given = header.startsWith("Bearer ") ? header.slice(7) : ""
  const a = Buffer.from(given)
  const b = Buffer.from(expected)

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }

  const [settings, knowledge] = await Promise.all([getBotSettings(), getKnowledge()])

  const instructions = [
    `You are ${settings.name}, the WhatsApp assistant for Living Faith Foundation's Sorting Out programme.`,
    "",
    "PERSONALITY:",
    settings.personality,
    "",
    "INSTRUCTIONS:",
    settings.instructions,
  ].join("\n")

  return NextResponse.json({
    ok: true,
    enabled: settings.enabled,
    instructions,
    handoffMessage: settings.handoffMessage,
    knowledge: knowledge.map((entry) => ({
      title: entry.title,
      category: entry.category,
      content: entry.content,
    })),
  })
}
