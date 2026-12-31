import { createFileRoute } from "@tanstack/react-router"
import { useCallback, useEffect, useRef, useState } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { LockKeyIcon } from "@hugeicons/core-free-icons"
import { Button } from "@/components/ui/button"
import { Brand } from "@/components/workspace"
import { Card, CardContent } from "@/components/ui/card"
import { Planner } from "@/components/planner"
import {
  ApiError,
  createPlanItem,
  fetchMe,
  fetchPlan,
  updateMe,
  updatePlanItem,
} from "@/lib/api"
import type { UserProfile } from "@/lib/api"
import type { Mutation } from "@/components/editor"
import { starter, todayInTimeZone } from "@/lib/plan"
import type { Item, Topic } from "@/lib/plan"
import { storageKey } from "@/lib/vault"

export const Route = createFileRoute("/")({ component: App })

type Loaded = { user: UserProfile; items: Array<Item> }

type StarterPending = {
  userId: string
  today: string
  mutations: Array<{ id: string; requestId: string }>
}

const starterStorageKey = "dossier.starterPending"

function readStarterPending(): StarterPending | null {
  try {
    const value: unknown = JSON.parse(
      sessionStorage.getItem(starterStorageKey) ?? "null"
    )
    if (!value || typeof value !== "object" || Array.isArray(value)) return null
    const record = value as Record<string, unknown>
    if (
      typeof record.userId !== "string" ||
      typeof record.today !== "string" ||
      !Array.isArray(record.mutations) ||
      record.mutations.length === 0
    )
      return null
    const mutations = record.mutations.filter(
      (entry): entry is { id: string; requestId: string } =>
        Boolean(
          entry &&
          typeof entry === "object" &&
          typeof (entry as Record<string, unknown>).id === "string" &&
          typeof (entry as Record<string, unknown>).requestId === "string"
        )
    )
    if (mutations.length !== record.mutations.length) return null
    return { userId: record.userId, today: record.today, mutations }
  } catch {
    return null
  }
}

function writeStarterPending(value: StarterPending | null) {
  try {
    if (value) sessionStorage.setItem(starterStorageKey, JSON.stringify(value))
    else sessionStorage.removeItem(starterStorageKey)
  } catch {
    return
  }
}

function upsertItem(items: Array<Item>, item: Item) {
  return items.some((existing) => existing.id === item.id)
    ? items.map((existing) => (existing.id === item.id ? item : existing))
    : [...items, item]
}

function App() {
  const [data, setData] = useState<Loaded | null>(null)
  const [loading, setLoading] = useState(true)
  const [locked, setLocked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [denied, setDenied] = useState<{
    status: number
    message: string
  } | null>(null)
  const [localVaultExists, setLocalVaultExists] = useState(false)
  const [starterPending, setStarterPending] = useState(false)
  const loadSeq = useRef(0)
  const dataSeq = useRef(0)
  const starterRef = useRef<StarterPending | null>(null)

  const applyData = useCallback(
    (updater: (current: Loaded | null) => Loaded | null) => {
      dataSeq.current += 1
      setData(updater)
    },
    []
  )

  const checkLocalVault = useCallback(() => {
    try {
      setLocalVaultExists(localStorage.getItem(storageKey) !== null)
    } catch {
      setLocalVaultExists(false)
    }
  }, [])

  const load = useCallback(async () => {
    const seq = ++loadSeq.current
    setLoading(true)
    setError("")
    setDenied(null)
    try {
      const [user, items] = await Promise.all([fetchMe(), fetchPlan()])
      if (seq !== loadSeq.current) return
      let nextUser = user
      const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone
      if (user.timezone === "UTC" && browserZone && browserZone !== "UTC") {
        try {
          nextUser = await updateMe({ timezone: browserZone })
        } catch {
          nextUser = user
        }
      }
      if (seq !== loadSeq.current) return
      const pending = readStarterPending()
      const today = todayInTimeZone(nextUser.timezone)
      if (
        pending &&
        pending.userId === nextUser.id &&
        pending.today === today
      ) {
        starterRef.current = pending
        setStarterPending(true)
      } else {
        if (pending) writeStarterPending(null)
        starterRef.current = null
        setStarterPending(false)
      }
      dataSeq.current += 1
      setData({ user: nextUser, items })
      setLocked(false)
    } catch (cause) {
      if (seq !== loadSeq.current) return
      if (
        cause instanceof ApiError &&
        (cause.status === 401 || cause.status === 403)
      ) {
        setDenied({ status: cause.status, message: cause.message })
        setData(null)
      } else {
        setError(
          cause instanceof Error ? cause.message : "Could not load your plan."
        )
      }
    } finally {
      if (seq === loadSeq.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    checkLocalVault()
    void load()
    function onStorage(event: StorageEvent) {
      if (event.key === storageKey || !event.key) checkLocalVault()
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [checkLocalVault, load])

  const handleAuthError = useCallback((cause: unknown) => {
    if (
      cause instanceof ApiError &&
      (cause.status === 401 || cause.status === 403)
    ) {
      dataSeq.current += 1
      setDenied({ status: cause.status, message: cause.message })
      setData(null)
      return true
    }
    return false
  }, [])

  const refresh = useCallback(async () => {
    const seq = ++dataSeq.current
    try {
      const [user, items] = await Promise.all([fetchMe(), fetchPlan()])
      if (seq !== dataSeq.current) return
      setData((current) => (current ? { user, items } : current))
    } catch (cause) {
      handleAuthError(cause)
    }
  }, [handleAuthError])

  const hasData = data !== null
  useEffect(() => {
    if (!hasData) return
    function refreshIfVisible() {
      if (document.visibilityState === "visible") void refresh()
    }
    document.addEventListener("visibilitychange", refreshIfVisible)
    window.addEventListener("focus", refreshIfVisible)
    window.addEventListener("online", refreshIfVisible)
    return () => {
      document.removeEventListener("visibilitychange", refreshIfVisible)
      window.removeEventListener("focus", refreshIfVisible)
      window.removeEventListener("online", refreshIfVisible)
    }
  }, [hasData, refresh])

  async function save(
    topic: Topic,
    prior: Item | undefined,
    mutation: Mutation
  ): Promise<"saved" | "conflict" | "error"> {
    dataSeq.current += 1
    setBusy(true)
    setError("")
    try {
      let item: Item
      if (prior) {
        item = await updatePlanItem(prior.id, {
          requestId: mutation.requestId,
          expectedRevision: prior.revision ?? 1,
          title: topic.title,
          date: topic.date,
          minutes: topic.minutes,
          notes: topic.notes,
          done: topic.done,
        })
      } else {
        if (!mutation.id) throw new Error("Missing item id.")
        item = await createPlanItem({
          requestId: mutation.requestId,
          id: mutation.id,
          title: topic.title,
          date: topic.date,
          minutes: topic.minutes,
          notes: topic.notes,
        })
      }
      applyData((current) =>
        current
          ? { ...current, items: upsertItem(current.items, item) }
          : current
      )
      return "saved"
    } catch (cause) {
      if (handleAuthError(cause)) return "error"
      if (cause instanceof ApiError && cause.status === 409 && cause.item) {
        const conflicted = cause.item
        applyData((current) =>
          current
            ? { ...current, items: upsertItem(current.items, conflicted) }
            : current
        )
        setError(
          "This item changed on another device. The latest version is shown; reopen it to edit."
        )
        return "conflict"
      }
      setError(
        cause instanceof Error ? cause.message : "Could not save. Try again."
      )
      return "error"
    } finally {
      setBusy(false)
    }
  }

  async function changeSettings(n: number) {
    dataSeq.current += 1
    setError("")
    try {
      const user = await updateMe({ defaultStudyMinutes: n })
      applyData((current) => (current ? { ...current, user } : current))
      return true
    } catch (cause) {
      if (handleAuthError(cause)) return false
      return false
    }
  }

  async function onImported() {
    const seq = ++dataSeq.current
    try {
      const [user, items] = await Promise.all([fetchMe(), fetchPlan()])
      if (seq !== dataSeq.current) return
      applyData((current) => (current ? { user, items } : current))
      checkLocalVault()
    } catch (cause) {
      handleAuthError(cause)
    }
  }

  async function addStarter() {
    if (!data) return
    dataSeq.current += 1
    setBusy(true)
    setError("")
    try {
      const today = todayInTimeZone(data.user.timezone)
      const userId = data.user.id
      const seed = starter(today)
      if (
        !starterRef.current ||
        starterRef.current.today !== today ||
        starterRef.current.userId !== userId
      ) {
        starterRef.current = {
          userId,
          today,
          mutations: seed.map(() => ({
            id: crypto.randomUUID(),
            requestId: crypto.randomUUID(),
          })),
        }
      }
      const pending = starterRef.current
      setStarterPending(true)
      writeStarterPending(pending)
      const mutations = pending.mutations
      for (let index = 0; index < seed.length; index += 1) {
        const item = seed[index]
        const mutation = mutations[index]
        const created = await createPlanItem({
          requestId: mutation.requestId,
          id: mutation.id,
          title: item.title,
          date: item.date,
          minutes: item.minutes,
          notes: item.notes,
        })
        applyData((current) =>
          current
            ? { ...current, items: upsertItem(current.items, created) }
            : current
        )
      }
      starterRef.current = null
      setStarterPending(false)
      writeStarterPending(null)
    } catch (cause) {
      if (handleAuthError(cause)) return
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not add the starter plan."
      )
    } finally {
      setBusy(false)
    }
  }

  if (denied)
    return (
      <main className="gate">
        <Card className="w-full max-w-md">
          <CardContent className="grid gap-5">
            <Brand />
            <h1 className="text-2xl font-semibold tracking-tight">
              Dossier is private
            </h1>
            <p role="alert">{denied.message}</p>
            <p className="text-sm text-muted-foreground">
              Open Dossier through Cloudflare Access and sign in with the
              allowed account.
            </p>
            <div>
              <Button onClick={() => window.location.reload()}>Reload</Button>
            </div>
          </CardContent>
        </Card>
      </main>
    )

  if (loading)
    return (
      <main className="gate">
        <Card className="w-full max-w-md">
          <CardContent className="grid gap-4">
            <Brand />
            <h1 className="text-2xl font-semibold tracking-tight">
              Opening your plan
            </h1>
            <p className="text-sm text-muted-foreground">
              Loading your synced study schedule…
            </p>
          </CardContent>
        </Card>
      </main>
    )

  if (locked)
    return (
      <main className="gate">
        <Card className="w-full max-w-md">
          <CardContent className="grid gap-5">
            <Brand />
            <h1 className="text-2xl font-semibold tracking-tight">
              Plan locked
            </h1>
            <p className="text-sm text-muted-foreground">
              Unlock to load your synced plan again. Your browser session stays
              signed in through Cloudflare Access.
            </p>
            <div>
              <Button onClick={() => void load()}>
                <HugeiconsIcon icon={LockKeyIcon} />
                Unlock plan
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>
    )

  if (!data)
    return (
      <main className="gate">
        <Card className="w-full max-w-md">
          <CardContent className="grid gap-5">
            <Brand />
            <h1 className="text-2xl font-semibold tracking-tight">
              Could not open Dossier
            </h1>
            {error && <p role="alert">{error}</p>}
            <div>
              <Button onClick={() => void load()}>Try again</Button>
            </div>
          </CardContent>
        </Card>
      </main>
    )

  return (
    <Planner
      items={data.items}
      user={data.user}
      busy={busy}
      error={error}
      clearError={() => setError("")}
      lock={() => {
        dataSeq.current += 1
        setData(null)
        setLocked(true)
        setError("")
      }}
      save={save}
      changeSettings={changeSettings}
      localVaultExists={localVaultExists}
      onImported={onImported}
      addStarter={addStarter}
      starterPending={starterPending}
    />
  )
}
