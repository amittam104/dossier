import { useEffect, useRef, useState } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { Cancel01Icon } from "@hugeicons/core-free-icons"
import type { Item, Topic } from "@/lib/plan"
import { format, shift } from "@/lib/plan"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

export type Mutation = { id?: string; requestId: string }
export type Actions = {
  busy: boolean
  error: string
  save: (topic: Topic, item?: Item, mutation?: Mutation) => Promise<boolean>
}
export function Editor({
  item,
  minutes,
  day,
  close,
  busy,
  error,
  save,
  userId,
}: Actions & {
  item?: Item
  minutes: number
  day: string
  close: () => void
  userId?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const mutationRef = useRef<Mutation | null>(null)
  const [date, setDate] = useState(day)
  const [title, setTitle] = useState(item?.title ?? "")
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      aria-labelledby="editor-title"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="line">
        <h2 id="editor-title">{item ? "Edit study item" : "Add study item"}</h2>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Close"
          disabled={busy}
          onClick={close}
        >
          <HugeiconsIcon icon={Cancel01Icon} />
        </Button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          if (!mutationRef.current)
            mutationRef.current = {
              id: item?.id ?? crypto.randomUUID(),
              requestId: crypto.randomUUID(),
            }
          void save(
            {
              title: title.trim(),
              minutes: Number(data.get("minutes")),
              date,
              notes: String(data.get("notes")).trim(),
              done: item?.done ?? false,
            },
            item,
            mutationRef.current
          )
        }}
      >
        <label>
          Topic
          <Input
            required
            maxLength={500}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What will you study?"
          />
        </label>
        <div className="fields">
          <label>
            Study date
            <Input
              required
              type="date"
              min="1900-01-01"
              max="9999-12-31"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            Minutes
            <Input
              type="number"
              required
              name="minutes"
              min={1}
              max={1440}
              defaultValue={String(item?.minutes ?? minutes)}
            />
          </label>
        </div>
        <Button
          variant="outline"
          type="button"
          disabled={!date}
          onClick={() => setDate(shift(date, 1))}
        >
          Move one day later
        </Button>
        <label>
          Study instructions
          <Textarea
            name="notes"
            maxLength={20000}
            defaultValue={item?.notes}
            placeholder="Add a clause, source or objective"
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <Button
            variant="outline"
            type="button"
            disabled={busy}
            onClick={close}
          >
            Cancel
          </Button>
          <Button disabled={busy || !title.trim()} type="submit">
            {item ? "Save changes" : "Add item"}
          </Button>
        </div>
      </form>
      {item && (
        <section className="history">
          <h3>History</h3>
          {item.history
            .map((entry, i) => {
              const before = i ? item.history[i - 1] : undefined
              const derived = !before
                ? "created"
                : before.done !== entry.done
                  ? entry.done
                    ? "completed"
                    : "reopened"
                  : before.date !== entry.date
                    ? "rescheduled"
                    : "edited"
              const action = entry.action ?? derived
              const label =
                action === "unknown"
                  ? "Historical entry · action unknown"
                  : action.charAt(0).toUpperCase() + action.slice(1)
              const actor =
                entry.actor === undefined
                  ? ""
                  : entry.actor === "unknown"
                    ? "Actor unknown"
                    : entry.actor === userId
                      ? "By you"
                      : `Actor ${entry.actor}`
              const unknown = new Set(entry.unknownFields ?? [])
              const beforeUnknown = new Set(before?.unknownFields ?? [])
              const dateKnown = !unknown.has("date")
              const beforeDateKnown = before
                ? !beforeUnknown.has("date")
                : false
              const completedUnknown =
                unknown.has("completedAt") || entry.completedAt === "unknown"
              return (
                <details key={`${entry.at ?? "unknown"}-${i}`}>
                  <summary>
                    {label} ·{" "}
                    {before &&
                      dateKnown &&
                      beforeDateKnown &&
                      before.date !== entry.date &&
                      format(before.date) + " → "}
                    {dateKnown
                      ? format(entry.date, { dateStyle: "medium" })
                      : "Date unknown"}
                  </summary>
                  {unknown.has("title") ? (
                    <em>Title unknown</em>
                  ) : (
                    <strong>{entry.title}</strong>
                  )}{" "}
                  ·{" "}
                  {unknown.has("minutes")
                    ? "Minutes unknown"
                    : `${entry.minutes} min`}{" "}
                  ·{" "}
                  {unknown.has("done")
                    ? "Completion state unknown"
                    : entry.done
                      ? "Complete"
                      : "Open"}
                  {completedUnknown && (
                    <small> · Completion time unknown</small>
                  )}
                  {unknown.has("notes") ? (
                    <p>Notes unknown</p>
                  ) : (
                    <p>{entry.notes}</p>
                  )}
                  <small>
                    {unknown.has("occurredAt") || !entry.at
                      ? "Time unknown"
                      : new Date(entry.at).toLocaleString()}
                    {actor && ` · ${actor}`}
                  </small>
                </details>
              )
            })
            .reverse()}
        </section>
      )}
    </dialog>
  )
}
