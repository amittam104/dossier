import { useEffect, useRef, useState } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { Cancel01Icon } from "@hugeicons/core-free-icons"
import type { Item, Topic } from "@/lib/plan"
import { format, shift } from "@/lib/plan"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

export type Actions = {
  busy: boolean
  error: string
  save: (topic: Topic, item?: Item) => Promise<boolean>
}
export function Editor({
  item,
  minutes,
  day,
  close,
  busy,
  error,
  save,
}: Actions & { item?: Item; minutes: number; day: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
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
          void save(
            {
              title: title.trim(),
              minutes: Number(data.get("minutes")),
              date,
              notes: String(data.get("notes")).trim(),
              done: item?.done ?? false,
            },
            item
          )
        }}
      >
        <label>
          Topic
          <Input
            required
            maxLength={120}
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
            maxLength={1200}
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
              const action = !before
                ? "Created"
                : before.done !== entry.done
                  ? entry.done
                    ? "Completed"
                    : "Reopened"
                  : before.date !== entry.date
                    ? "Rescheduled"
                    : "Edited"
              return (
                <details key={entry.at}>
                  <summary>
                    {action} ·{" "}
                    {before &&
                      before.date !== entry.date &&
                      format(before.date) + " → "}
                    {format(entry.date, { dateStyle: "medium" })}
                  </summary>
                  <strong>{entry.title}</strong> · {entry.minutes} min ·{" "}
                  {entry.done ? "Complete" : "Open"}
                  <p>{entry.notes}</p>
                  <small>{new Date(entry.at).toLocaleString()}</small>
                </details>
              )
            })
            .reverse()}
        </section>
      )}
    </dialog>
  )
}
