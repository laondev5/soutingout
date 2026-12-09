"use client"

import { useState, useTransition } from "react"
import { Bot, Loader2, Pencil, Plus, Sparkles, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import type { BotSettings } from "@/lib/whatsapp"
import {
  deleteKnowledgeEntry,
  listKnowledge,
  saveBotSettingsAction,
  saveKnowledgeEntry,
  seedKnowledgeExamples,
  type KnowledgeEntry,
  type KnowledgeInput,
} from "@/actions/bot.actions"

type Draft = KnowledgeInput & { id?: string }

const BLANK: Draft = { title: "", content: "", category: "General", isActive: true }

export function BotSettingsClient({
  initialSettings,
  initialEntries,
  configured,
  llmConfigured,
}: {
  initialSettings: BotSettings
  initialEntries: KnowledgeEntry[]
  configured: boolean
  llmConfigured: boolean
}) {
  const [settings, setSettings] = useState(initialSettings)
  const [entries, setEntries] = useState(initialEntries)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [deleting, setDeleting] = useState<KnowledgeEntry | null>(null)
  const [saving, setSaving] = useState(false)
  const [savingEntry, setSavingEntry] = useState(false)
  const [pending, startTransition] = useTransition()

  async function refreshEntries() {
    const result = await listKnowledge()
    if (result.ok) setEntries(result.entries)
  }

  async function saveSettings() {
    setSaving(true)
    try {
      const result = await saveBotSettingsAction(settings)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Bot settings saved.")
    } finally {
      setSaving(false)
    }
  }

  async function saveEntry() {
    if (!draft) return
    setSavingEntry(true)
    try {
      const result = await saveKnowledgeEntry(draft)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(draft.id ? "Entry updated." : "Entry added.")
      setDraft(null)
      await refreshEntries()
    } finally {
      setSavingEntry(false)
    }
  }

  function seed() {
    startTransition(async () => {
      const result = await seedKnowledgeExamples()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      if (result.created === 0) {
        toast.info("The starter entries already exist — nothing to add.")
      } else {
        toast.success(`Added ${result.created} starter entries. Edit them to match your answers.`)
      }
      await refreshEntries()
    })
  }

  async function confirmDelete() {
    if (!deleting) return
    const result = await deleteKnowledgeEntry(deleting.id)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    toast.success("Entry deleted.")
    setDeleting(null)
    await refreshEntries()
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">WhatsApp bot</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The bot answers from the knowledge base below, in the voice you set here. When it cannot
          answer, the conversation moves to the Inbox for a person to take over.
        </p>
      </div>

      {!configured || !llmConfigured ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {!configured
            ? "WhatsApp credentials are missing on this deployment, so the bot cannot send or receive."
            : "No language model key (GEMINI_API_KEY or GROQ_API_KEY) is set, so the bot cannot generate replies."}
        </p>
      ) : null}

      <Card className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Bot className="size-5" />
            </div>
            <div>
              <h2 className="font-medium">Identity</h2>
              <p className="text-sm text-muted-foreground">
                The name and character people meet on WhatsApp.
              </p>
            </div>
          </div>
          <label className="flex shrink-0 items-center gap-2 text-sm">
            <Checkbox
              checked={settings.enabled}
              onCheckedChange={(checked) =>
                setSettings({ ...settings, enabled: checked === true })
              }
            />
            Bot replies automatically
          </label>
        </div>

        <div className="mt-5 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="bot-name">Bot name</Label>
            <Input
              id="bot-name"
              value={settings.name}
              maxLength={40}
              onChange={(event) => setSettings({ ...settings, name: event.target.value })}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="bot-personality">Personality</Label>
            <Textarea
              id="bot-personality"
              rows={3}
              value={settings.personality}
              onChange={(event) => setSettings({ ...settings, personality: event.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              How it should sound — tone, warmth, formality.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="bot-instructions">What it should do</Label>
            <Textarea
              id="bot-instructions"
              rows={5}
              value={settings.instructions}
              onChange={(event) => setSettings({ ...settings, instructions: event.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              Guardrails and goals: what to help with, what never to say, when to hand off.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="bot-handoff">Message when it hands over to the team</Label>
            <Textarea
              id="bot-handoff"
              rows={2}
              value={settings.handoffMessage}
              onChange={(event) =>
                setSettings({ ...settings, handoffMessage: event.target.value })
              }
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <Button onClick={saveSettings} disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            Save bot settings
          </Button>
        </div>
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-medium">Knowledge base</h2>
            <p className="text-sm text-muted-foreground">
              The only facts the bot is allowed to state. Keep entries short and current.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={seed} disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              Add starter entries
            </Button>
            <Button onClick={() => setDraft({ ...BLANK })}>
              <Plus className="size-4" /> Add entry
            </Button>
          </div>
        </div>

        {entries.length === 0 ? (
          <div className="mt-5 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            Nothing here yet — the bot will only use its instructions until you add knowledge. Use
            “Add starter entries” for a first draft.
          </div>
        ) : (
          <ul className="mt-4 divide-y rounded-lg border">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-start gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium">{entry.title}</span>
                    <Badge variant="secondary">{entry.category}</Badge>
                    {!entry.isActive ? <Badge variant="outline">Hidden</Badge> : null}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{entry.content}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edit ${entry.title}`}
                    onClick={() =>
                      setDraft({
                        id: entry.id,
                        title: entry.title,
                        content: entry.content,
                        category: entry.category,
                        isActive: entry.isActive,
                      })
                    }
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${entry.title}`}
                    onClick={() => setDeleting(entry)}
                  >
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Dialog open={draft !== null} onOpenChange={(open) => !open && setDraft(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit entry" : "Add entry"}</DialogTitle>
            <DialogDescription>
              One topic per entry, written the way you would say it. The bot quotes this almost
              verbatim.
            </DialogDescription>
          </DialogHeader>

          {draft ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="entry-title">Title</Label>
                <Input
                  id="entry-title"
                  value={draft.title}
                  placeholder="e.g. How to pay by bank transfer"
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="entry-category">Category</Label>
                <Input
                  id="entry-category"
                  value={draft.category}
                  placeholder="General"
                  onChange={(event) => setDraft({ ...draft, category: event.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="entry-content">What the bot should know</Label>
                <Textarea
                  id="entry-content"
                  rows={8}
                  value={draft.content}
                  onChange={(event) => setDraft({ ...draft, content: event.target.value })}
                />
              </div>

              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={draft.isActive}
                  onCheckedChange={(checked) =>
                    setDraft({ ...draft, isActive: checked === true })
                  }
                />
                Use this entry when answering
              </label>
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)} disabled={savingEntry}>
              Cancel
            </Button>
            <Button onClick={saveEntry} disabled={savingEntry}>
              {savingEntry ? <Loader2 className="size-4 animate-spin" /> : null}
              {draft?.id ? "Save changes" : "Add entry"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleting?.title}” will stop being used in answers immediately. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
