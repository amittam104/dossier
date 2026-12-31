import { useEffect, useState } from "react"
import { HugeiconsIcon as Icon } from "@hugeicons/react"
import {
  Add01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Clock01Icon,
  PencilEdit02Icon,
  Tick02Icon,
  BookOpen01Icon,
} from "@hugeicons/core-free-icons"
import { Editor } from "./editor"
import type { Actions, Mutation } from "./editor"
import { Workspace, Settings } from "./workspace"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import type { Item, Topic } from "@/lib/plan"
import {
  format,
  monday,
  month,
  parse,
  shift,
  todayInTimeZone,
} from "@/lib/plan"
import type { UserProfile } from "@/lib/api"
import { Button } from "@/components/ui/button"

type View = "Today" | "Day" | "Week" | "Month"
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const longDate = (date: string) => format(date, { dateStyle: "full" })
const monthName = (date: string) =>
  format(date, { month: "long", year: "numeric" })

function Calendar({
  day,
  items,
  select,
  large = false,
  today,
  display = day,
}: {
  day: string
  items: Array<Item>
  select: (day: string) => void
  large?: boolean
  today: string
  display?: string
}) {
  const first = month(display)
  const start = monday(first)
  return (
    <div className={large ? "calendar large" : "calendar"}>
      {weekdays.map((d) => (
        <span key={d}>{d}</span>
      ))}
      {Array.from({ length: 42 }, (_, i) => {
        const date = shift(start, i)
        if (monday(date) >= month(first, 1)) return null
        const scheduled = items.filter((t) => t.date === date)
        return (
          <button
            key={date}
            className={month(date) !== first ? "dim" : ""}
            aria-current={date === today ? "date" : undefined}
            aria-pressed={date === day}
            aria-label={longDate(date) + ", " + scheduled.length + " planned"}
            onClick={() => select(date)}
          >
            <b>{parse(date).getDate()}</b>
            {scheduled.length > 0 && (
              <>
                <i
                  className={scheduled.every((t) => t.done) ? "finished" : ""}
                />
                {large && (
                  <>
                    <small>{scheduled.length} planned</small>
                    <em>{scheduled[0].title}</em>
                  </>
                )}
              </>
            )}
          </button>
        )
      })}
    </div>
  )
}

function Arrows({ move, label }: { move: (n: number) => void; label: string }) {
  return (
    <div className="flex">
      <Button
        size="icon"
        variant="ghost"
        aria-label={"Previous " + label}
        onClick={() => move(-1)}
      >
        <Icon icon={ArrowLeft01Icon} />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={"Next " + label}
        onClick={() => move(1)}
      >
        <Icon icon={ArrowRight01Icon} />
      </Button>
    </div>
  )
}

export function Planner({
  items,
  user,
  lock,
  busy,
  save,
  error,
  clearError,
  changeSettings,
  localVaultExists,
  onImported,
  addStarter,
  starterPending,
}: Omit<Actions, "save"> & {
  items: Array<Item>
  user: UserProfile
  lock: () => void
  clearError: () => void
  save: (
    topic: Topic,
    item: Item | undefined,
    mutation: Mutation
  ) => Promise<"saved" | "conflict" | "error">
  changeSettings: (n: number) => Promise<boolean>
  localVaultExists: boolean
  onImported: () => Promise<void>
  addStarter: () => Promise<void>
  starterPending: boolean
}) {
  const [settings, setSettings] = useState(false)
  const [minutes, setMinutes] = useState(user.defaultStudyMinutes)
  const [today, setToday] = useState(() => todayInTimeZone(user.timezone))
  const [view, setView] = useState<View>("Today")
  const [selected, setSelected] = useState(today)
  const day = view === "Today" ? today : selected
  const [mini, setMini] = useState(month(today))
  const [editing, setEditing] = useState<{ date: string; item?: Item }>()
  useEffect(() => {
    setMinutes(user.defaultStudyMinutes)
  }, [user.defaultStudyMinutes])
  useEffect(() => {
    setToday(todayInTimeZone(user.timezone))
    const timer = setInterval(
      () => setToday(todayInTimeZone(user.timezone)),
      15000
    )
    return () => clearInterval(timer)
  }, [user.timezone])
  const start = monday(day)
  const week = items.filter((t) => t.date >= start && t.date < shift(start, 7))
  const daily = items.filter((t) => t.date === day)
  const next = daily.find((t) => !t.done)
  const overdue = items
    .filter((t) => t.date < today && !t.done)
    .sort((a, b) => a.date.localeCompare(b.date))
  function go(v: View, date: string) {
    setView(v)
    setSelected(date)
    setMini(month(date))
    window.scrollTo(0, 0)
  }
  function edit(date: string, item?: Item) {
    clearError()
    setEditing({ date, item })
  }
  function toggle(t: Item) {
    void save({ ...t, done: !t.done }, t, { requestId: crypto.randomUUID() })
  }
  function row(t: Item) {
    return (
      <div className="study" key={t.id}>
        <button
          className="check"
          aria-pressed={t.done}
          disabled={busy}
          aria-label={(t.done ? "Reopen " : "Complete ") + t.title}
          onClick={() => toggle(t)}
        >
          <span>{t.done && <Icon icon={Tick02Icon} size={15} />}</span>
        </button>
        <button
          className="rowtitle"
          disabled={busy}
          onClick={() => edit(t.date, t)}
        >
          <strong className={t.done ? "completed" : ""}>{t.title}</strong>
          <small>
            {t.date < today && !t.done && format(t.date) + " · "}
            {t.minutes} min
          </small>
          <Icon icon={PencilEdit02Icon} size={17} />
        </button>
      </div>
    )
  }
  const count = week.filter((t) => t.done).length
  const remaining = daily
    .filter((t) => !t.done)
    .reduce((sum, t) => sum + t.minutes, 0)
  const isToday = view === "Today"
  const isDay = isToday || view === "Day"
  return (
    <Workspace
      busy={busy}
      lock={lock}
      email={user.email}
      page={settings ? "Settings" : isToday ? "Today" : "Schedule"}
      navigate={(page) => {
        setSettings(page === "Settings")
        if (page !== "Settings") go(page === "Today" ? "Today" : "Week", today)
      }}
    >
      {settings ? (
        <Settings
          minutes={minutes}
          change={async (n) => {
            const ok = await changeSettings(n)
            if (ok) setMinutes(n)
            return ok
          }}
          user={user}
          localVaultExists={localVaultExists}
          onImported={onImported}
        />
      ) : (
        <>
          {localVaultExists && (
            <Card className="mb-6">
              <CardContent className="panel flex flex-wrap items-center justify-between gap-3">
                <div>
                  <strong>Local encrypted plan found</strong>
                  <p>
                    Preview and import it from Settings. The original copy stays
                    in this browser.
                  </p>
                </div>
                <Button variant="outline" onClick={() => setSettings(true)}>
                  Import local plan
                </Button>
              </CardContent>
            </Card>
          )}
          <div className="line headline">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">
                {isToday ? "Today" : "Schedule"}
              </h1>
              <p>
                {isDay
                  ? longDate(day)
                  : view === "Month"
                    ? monthName(day)
                    : format(start) +
                      " – " +
                      format(shift(start, 6), { dateStyle: "medium" })}
              </p>
            </div>
            <Button size="lg" onClick={() => edit(day)}>
              <Icon icon={Add01Icon} />
              Add item
            </Button>
          </div>
          {!isToday && (
            <div className="line tools">
              <div>
                {(["Day", "Week", "Month"] as const).map((v) => (
                  <Button
                    variant={v === view ? "default" : "ghost"}
                    key={v}
                    aria-pressed={v === view}
                    onClick={() => go(v, day)}
                  >
                    {v}
                  </Button>
                ))}
              </div>
              <Arrows
                label={view.toLowerCase()}
                move={(n) =>
                  go(
                    view,
                    view === "Month"
                      ? month(day, n)
                      : shift(day, n * (view === "Week" ? 7 : 1))
                  )
                }
              />
            </div>
          )}
          {!editing && error && <p role="alert">{error}</p>}
          {isDay ? (
            <div className="dashboard">
              <div className="stack">
                <Card>
                  <CardContent className="focus-card">
                    <div className="eyebrow">
                      <Icon icon={BookOpen01Icon} size={18} />
                      {next
                        ? "Up next"
                        : daily.length
                          ? "All done"
                          : "Open day"}
                      {next && (
                        <>
                          <span>·</span>
                          {next.minutes} min
                        </>
                      )}
                    </div>
                    <h2>
                      {next?.title ??
                        (daily.length
                          ? "Study plan complete"
                          : "Nothing scheduled")}
                    </h2>
                    <p>
                      {next?.notes ||
                        (next
                          ? "Open this item to add study instructions."
                          : daily.length
                            ? "Every item for this day is complete."
                            : "Add a study item or choose another day.")}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {next ? (
                        <>
                          <Button
                            variant="default"
                            disabled={busy}
                            onClick={() => toggle(next)}
                          >
                            <Icon icon={Tick02Icon} />
                            Mark complete
                          </Button>
                          <Button
                            variant="ghost"
                            disabled={busy}
                            onClick={() => edit(day, next)}
                          >
                            Edit
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            variant="default"
                            onClick={() => go("Week", day)}
                          >
                            View week
                          </Button>
                          {items.length === 0 && !starterPending && (
                            <Button
                              variant="outline"
                              disabled={busy}
                              onClick={() => void addStarter()}
                            >
                              Add starter plan
                            </Button>
                          )}
                        </>
                      )}
                      {starterPending && (
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() => void addStarter()}
                        >
                          Resume starter plan
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
                {daily.length > 0 && (
                  <Card>
                    <CardContent className="panel agenda">
                      <div className="line">
                        <h2>Study plan</h2>
                        <small aria-live="polite">
                          <Icon icon={Clock01Icon} size={16} />
                          {remaining} min left
                        </small>
                      </div>
                      {daily.map(row)}
                    </CardContent>
                  </Card>
                )}
                {isToday && overdue.length > 0 && (
                  <Card>
                    <CardContent className="panel agenda">
                      <h2>Overdue</h2>
                      {overdue.map(row)}
                    </CardContent>
                  </Card>
                )}
              </div>
              <aside className="stack">
                <Card>
                  <CardContent className="panel mini">
                    <div className="line">
                      <h2>{monthName(mini)}</h2>
                      <Arrows
                        label="month"
                        move={(n) => setMini(month(mini, n))}
                      />
                    </div>
                    <Calendar
                      day={day}
                      display={mini}
                      today={today}
                      items={items}
                      select={(date) => go("Day", date)}
                      key={mini}
                    />
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="panel progress">
                    <div className="line">
                      <h2>
                        {monday(today) === start
                          ? "This week"
                          : "Week of " + format(start)}
                      </h2>
                      <strong>
                        {count} / {week.length}
                      </strong>
                    </div>
                    <Progress
                      value={(count * 100) / (week.length || 1)}
                      aria-label="Weekly completion"
                    />
                    <small>
                      {week
                        .filter((t) => t.done)
                        .reduce((sum, t) => sum + t.minutes, 0)}{" "}
                      of {week.reduce((sum, t) => sum + t.minutes, 0)} study
                      minutes complete
                    </small>
                  </CardContent>
                </Card>
              </aside>
            </div>
          ) : view === "Month" ? (
            <Card>
              <CardContent className="panel">
                <Calendar
                  day={day}
                  today={today}
                  items={items}
                  select={(date) => go("Day", date)}
                  large
                />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="panel week">
                {weekdays.map((name, i) => {
                  const date = shift(start, i)
                  return (
                    <div key={name} className="weekday">
                      <button
                        onClick={() => go("Day", date)}
                        className={date === today ? "current" : ""}
                      >
                        {name}, {format(date)}
                      </button>
                      <div>{items.filter((t) => t.date === date).map(row)}</div>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={"Add item for " + format(date)}
                        onClick={() => edit(date)}
                      >
                        <Icon icon={Add01Icon} />
                      </Button>
                    </div>
                  )
                })}
              </CardContent>
            </Card>
          )}
        </>
      )}
      {editing && (
        <Editor
          {...editing}
          minutes={minutes}
          day={editing.date}
          busy={busy}
          error={error}
          userId={user.id}
          close={() => {
            setEditing(undefined)
            clearError()
          }}
          save={async (topic, prior, mutation) => {
            if (!mutation) return false
            const result = await save(topic, prior, mutation)
            if (result === "saved") {
              setEditing(undefined)
              clearError()
              if (topic.date !== day) go("Day", topic.date)
            } else if (result === "conflict") {
              setEditing(undefined)
            }
            return result === "saved"
          }}
        />
      )}
    </Workspace>
  )
}
