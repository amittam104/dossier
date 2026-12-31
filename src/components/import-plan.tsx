import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { importPlan } from "@/lib/api"
import type { ImportItemPayload, ImportResult } from "@/lib/api"
import { isUuid, isValidDateKey } from "@/lib/plan"
import { durationKey, readPlan, storageKey } from "@/lib/vault"

type Preview = {
  rawCount: number
  ready: Array<ImportItemPayload>
  historyCount: number
  missingDates: Array<{ id: string; title: string; date: string }>
  invalidOther: number
  defaultMinutes?: number
}

function buildPreview(
  items: Array<unknown>,
  defaultRaw: string | null
): Preview {
  const ready: Array<ImportItemPayload> = []
  const missingDates: Array<{ id: string; title: string; date: string }> = []
  let invalidOther = 0
  let historyCount = 0
  for (const raw of items) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      invalidOther += 1
      continue
    }
    const item = raw as Record<string, unknown>
    const id = typeof item.id === "string" && isUuid(item.id) ? item.id : ""
    const title = typeof item.title === "string" ? item.title : ""
    const date = typeof item.date === "string" ? item.date : ""
    if (!isValidDateKey(date) || !date) {
      missingDates.push({
        id: id || "unknown",
        title: title || "Untitled item",
        date: date || "missing date",
      })
      continue
    }
    if (
      !id ||
      !title.trim() ||
      title.length > 500 ||
      typeof item.minutes !== "number" ||
      !Number.isInteger(item.minutes) ||
      item.minutes < 1 ||
      item.minutes > 1440 ||
      typeof item.notes !== "string" ||
      item.notes.length > 20000 ||
      typeof item.done !== "boolean" ||
      (item.history !== undefined && !Array.isArray(item.history))
    ) {
      invalidOther += 1
      continue
    }
    const minutes = item.minutes
    const notes = item.notes
    const done = item.done
    const historyRaw = Array.isArray(item.history) ? item.history : []
    if (historyRaw.length > 2000) {
      invalidOther += 1
      continue
    }
    const history = historyRaw.map((entry) => {
      const record =
        entry && typeof entry === "object" && !Array.isArray(entry)
          ? (entry as Record<string, unknown>)
          : {}
      return {
        title: typeof record.title === "string" ? record.title : null,
        date: typeof record.date === "string" ? record.date : null,
        minutes: typeof record.minutes === "number" ? record.minutes : null,
        notes: typeof record.notes === "string" ? record.notes : null,
        done: typeof record.done === "boolean" ? record.done : null,
        at: typeof record.at === "string" ? record.at : null,
      }
    })
    historyCount += history.length
    ready.push({
      id,
      title,
      date,
      minutes,
      notes,
      done,
      history,
    })
  }
  let defaultMinutes: number | undefined
  if (defaultRaw !== null) {
    const parsed = Number(defaultRaw)
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 1440)
      defaultMinutes = parsed
  }
  return {
    rawCount: items.length,
    ready,
    historyCount,
    missingDates,
    invalidOther,
    defaultMinutes,
  }
}

export function ImportPlan({
  localVaultExists,
  onImported,
}: {
  localVaultExists: boolean
  onImported: () => Promise<void>
}) {
  const [step, setStep] = useState<
    "idle" | "password" | "preview" | "importing" | "done"
  >("idle")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [preview, setPreview] = useState<Preview | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)

  function reset() {
    setStep("idle")
    setPassword("")
    setError("")
    setPreview(null)
    setResult(null)
  }

  async function unlock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")
    try {
      const raw = localStorage.getItem(storageKey)
      if (!raw) {
        setError("No local encrypted plan was found in this browser.")
        setStep("idle")
        return
      }
      const items = await readPlan(password, raw)
      setPassword("")
      setPreview(buildPreview(items, localStorage.getItem(durationKey)))
      setStep("preview")
    } catch {
      setPassword("")
      setError("Could not unlock this local plan. Check your password.")
    }
  }

  async function confirm() {
    if (!preview) return
    setStep("importing")
    setError("")
    const chunks: Array<Array<ImportItemPayload>> = []
    for (let index = 0; index < preview.ready.length; index += 100)
      chunks.push(preview.ready.slice(index, index + 100))
    if (chunks.length === 0) chunks.push([])
    const totals: ImportResult = {
      imported: 0,
      importedHistory: 0,
      skippedExisting: 0,
      skippedConflict: 0,
      invalid: 0,
    }
    try {
      for (let index = 0; index < chunks.length; index += 1) {
        const response = await importPlan({
          requestId: crypto.randomUUID(),
          items: chunks[index],
          defaultMinutes: index === 0 ? preview.defaultMinutes : undefined,
        })
        totals.imported += response.imported
        totals.importedHistory += response.importedHistory
        totals.skippedExisting += response.skippedExisting
        totals.skippedConflict += response.skippedConflict
        totals.invalid += response.invalid
      }
      setResult(totals)
      setStep("done")
      await onImported()
    } catch (cause) {
      setStep("preview")
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not import the local plan. Try again."
      )
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Import local plan</CardTitle>
        <CardDescription>
          Your previous planner is still encrypted in this browser. Unlock it
          here to preview its records, then choose whether to import them. Your
          original local copy is kept unchanged, and your password or key is
          never sent.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        {!localVaultExists && step === "idle" && (
          <p className="text-muted-foreground">
            No local encrypted plan was found in this browser. Open this page in
            the browser where the old planner was saved to import it.
          </p>
        )}
        {localVaultExists && step === "idle" && (
          <div>
            <Button onClick={() => setStep("password")}>
              Import local plan
            </Button>
          </div>
        )}
        {step === "password" && (
          <form className="grid max-w-md gap-4" onSubmit={unlock}>
            <p className="text-muted-foreground">
              Enter the password for the old local plan. It stays in this page
              and is not sent to Dossier.
            </p>
            <label className="grid gap-2 font-medium">
              Old plan password
              <Input
                required
                type="password"
                value={password}
                autoComplete="off"
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Preview import</Button>
              <Button type="button" variant="outline" onClick={reset}>
                Cancel
              </Button>
            </div>
          </form>
        )}
        {preview && (step === "preview" || step === "importing") && (
          <div className="grid gap-4">
            <div className="grid gap-2">
              <p>
                Found {preview.rawCount} local{" "}
                {preview.rawCount === 1 ? "item" : "items"} with{" "}
                {preview.historyCount} history{" "}
                {preview.historyCount === 1 ? "entry" : "entries"}.
              </p>
              <p>
                Ready to import: {preview.ready.length}{" "}
                {preview.ready.length === 1 ? "item" : "items"}.
              </p>
              {preview.defaultMinutes !== undefined && (
                <p>Default study minutes: {preview.defaultMinutes}.</p>
              )}
              {preview.missingDates.length > 0 && (
                <div>
                  <p>
                    Skipped {preview.missingDates.length} with a missing or
                    invalid study date:
                  </p>
                  <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                    {preview.missingDates.slice(0, 8).map((item) => (
                      <li key={item.id}>
                        {item.title} · {item.date}
                      </li>
                    ))}
                    {preview.missingDates.length > 8 && (
                      <li>and {preview.missingDates.length - 8} more</li>
                    )}
                  </ul>
                </div>
              )}
              {preview.invalidOther > 0 && (
                <p>
                  Skipped {preview.invalidOther} invalid local{" "}
                  {preview.invalidOther === 1 ? "item" : "items"}.
                </p>
              )}
              <p className="text-muted-foreground">
                Only the confirmed records above are sent. UUIDs, notes,
                durations, completion state and prior snapshots are preserved;
                unknown historical details are marked unknown. Existing cloud
                records with the same ID are never overwritten.
              </p>
            </div>
            {error && <p role="alert">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={
                  step === "importing" ||
                  (preview.ready.length === 0 &&
                    preview.defaultMinutes === undefined)
                }
                onClick={() => void confirm()}
              >
                {step === "importing"
                  ? "Importing…"
                  : `Import ${preview.ready.length} ${preview.ready.length === 1 ? "item" : "items"}`}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={step === "importing"}
                onClick={reset}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
        {step === "done" && result && (
          <div className="grid gap-3">
            <p>
              Imported {result.imported}{" "}
              {result.imported === 1 ? "item" : "items"} with{" "}
              {result.importedHistory} history{" "}
              {result.importedHistory === 1 ? "entry" : "entries"}.
            </p>
            {result.skippedExisting > 0 && (
              <p>
                {result.skippedExisting} already existed in Dossier and{" "}
                {result.skippedExisting === 1 ? "was" : "were"} left unchanged.
              </p>
            )}
            {result.skippedConflict > 0 && (
              <p>
                {result.skippedConflict} matched existing cloud IDs but differed
                from the cloud version, so{" "}
                {result.skippedConflict === 1 ? "it was" : "they were"} left
                unchanged instead of overwriting.
              </p>
            )}
            {result.invalid > 0 && (
              <p>{result.invalid} invalid local records were skipped.</p>
            )}
            <p className="text-muted-foreground">
              Your original encrypted plan is still in this browser.
            </p>
            <div>
              <Button type="button" variant="outline" onClick={reset}>
                Close
              </Button>
            </div>
          </div>
        )}
        {error && step !== "preview" && step !== "importing" && (
          <p role="alert">{error}</p>
        )}
      </CardContent>
    </Card>
  )
}
