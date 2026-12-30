import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { LockKeyIcon } from "@hugeicons/core-free-icons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Brand } from "@/components/workspace"
import { Card, CardContent } from "@/components/ui/card"
import { Planner } from "@/components/planner"
import { openPlan, savePlan, storageKey } from "@/lib/vault"
import { revise } from "@/lib/plan"

export const Route = createFileRoute("/")({ component: App })

function App() {
  const [vault, setVault] = useState<Awaited<
    ReturnType<typeof openPlan>
  > | null>(null)
  const [existing, setExisting] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    function check() {
      try {
        setExisting(localStorage.getItem(storageKey) !== null)
      } catch {
        setError("Allow local storage to use this planner.")
      }
    }
    check()
    function changed(event: StorageEvent) {
      if (event.key === storageKey || !event.key) {
        setVault(null)
        check()
        setError("Your plan changed in another tab. Unlock it again.")
      }
    }
    window.addEventListener("storage", changed)
    return () => window.removeEventListener("storage", changed)
  }, [])
  if (vault)
    return (
      <Planner
        items={vault.items}
        busy={busy}
        error={error}
        clearError={() => setError("")}
        lock={() => {
          setVault(null)
          setError("")
        }}
        save={async (topic, prior) => {
          setBusy(true)
          setError("")
          try {
            const updated = revise(topic, prior)
            const items = prior
              ? vault.items.map((i) => (i.id === prior.id ? updated : i))
              : [...vault.items, updated]
            const next = await savePlan({ ...vault, items })
            setVault((current) => (current === vault ? next : current))
            return true
          } catch {
            setError(
              "Not saved. Check browser storage or reload to pick up changes from another tab."
            )
            return false
          } finally {
            setBusy(false)
          }
        }}
      />
    )
  return (
    <main className="gate">
      <Card className="w-full max-w-md">
        <CardContent className="grid gap-5">
          <Brand />
          <h1 className="text-2xl font-semibold tracking-tight">
            {existing === undefined
              ? "Study planner"
              : existing
                ? "Unlock your plan"
                : "Your study planner"}
          </h1>
          {existing !== undefined && (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                const data = new FormData(e.currentTarget)
                const password = String(data.get("password"))
                if (!existing && password !== data.get("confirm")) {
                  setError("Passwords must match.")
                  return
                }
                setBusy(true)
                try {
                  const raw = localStorage.getItem(storageKey)
                  if (!!raw !== existing) {
                    setExisting(!!raw)
                    setError("Storage changed. Please try again.")
                    return
                  }
                  const opened = await openPlan(password, raw)
                  const current = localStorage.getItem(storageKey)
                  if (current !== opened.raw) {
                    setExisting(current !== null)
                    setError(
                      "Your plan changed in another tab. Unlock it again."
                    )
                    return
                  }
                  setVault(opened)
                  setExisting(true)
                  setError("")
                } catch {
                  setError(
                    existing
                      ? "Could not unlock this plan. Check your password."
                      : "Could not save. Use localhost or HTTPS and allow browser storage."
                  )
                } finally {
                  setBusy(false)
                }
              }}
            >
              <p>
                {existing
                  ? "Enter your password to see your study schedule."
                  : "Start with an editable regulatory affairs plan. Choose a password to encrypt it in this browser."}
              </p>
              <label>
                {existing ? "Password" : "Create password"}
                <Input
                  required
                  minLength={10}
                  type="password"
                  name="password"
                  placeholder="At least 10 characters"
                  autoComplete={existing ? "current-password" : "new-password"}
                />
              </label>
              {!existing && (
                <label>
                  Confirm password
                  <Input
                    required
                    type="password"
                    name="confirm"
                    autoComplete="new-password"
                  />
                </label>
              )}
              <Button type="submit" disabled={busy}>
                <HugeiconsIcon icon={LockKeyIcon} />
                {existing ? "Unlock plan" : "Create private plan"}
              </Button>
              <small>
                Only on this browser. No sync or password recovery. Clearing
                site data removes your plan.
              </small>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
        </CardContent>
      </Card>
    </main>
  )
}
