import { HugeiconsIcon as Icon } from "@hugeicons/react"
import {
  Calendar01Icon,
  DashboardSquare01Icon,
  LockKeyIcon,
  Settings01Icon,
  FolderLibraryIcon,
} from "@hugeicons/core-free-icons"
import type { ReactNode } from "react"
import {
  Sidebar,
  SidebarHeader,
  SidebarFooter,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useState } from "react"
import { ImportPlan } from "./import-plan"
import type { UserProfile } from "@/lib/api"

export function Brand() {
  return (
    <div className="flex items-center gap-2 text-lg font-semibold">
      <Icon icon={FolderLibraryIcon} size={23} />
      Dossier
    </div>
  )
}
type Page = "Today" | "Schedule" | "Settings"
type Props = { page: Page; navigate: (page: Page) => void }
function Navigation({ page, navigate }: Props) {
  const { setOpenMobile } = useSidebar()
  function entry(label: Page, icon: typeof Calendar01Icon) {
    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          isActive={page === label}
          aria-current={page === label ? "page" : undefined}
          onClick={() => {
            setOpenMobile(false)
            navigate(label)
          }}
        >
          <Icon icon={icon} />
          <span>{label}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    )
  }
  return (
    <Sidebar>
      <SidebarHeader className="h-14 justify-center px-4">
        <Brand />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Planner</SidebarGroupLabel>
          <SidebarMenu>
            {entry("Today", DashboardSquare01Icon)}
            {entry("Schedule", Calendar01Icon)}
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Coming later</SidebarGroupLabel>
          <ul className="grid gap-3 px-2 py-1 text-sm text-muted-foreground">
            {[
              "Learning journal",
              "Flashcards",
              "Test portal",
              "Study companion",
              "Mock interviews",
            ].map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>{entry("Settings", Settings01Icon)}</SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
export function Workspace({
  page,
  navigate,
  lock,
  busy,
  email,
  children,
}: Props & {
  lock: () => void
  busy: boolean
  email?: string
  children: ReactNode
}) {
  return (
    <SidebarProvider>
      <Navigation page={page} navigate={navigate} />
      <SidebarInset className="min-w-0">
        <header className="flex h-14 items-center gap-3 border-b px-4 md:px-6">
          <SidebarTrigger />
          <Separator
            orientation="vertical"
            className="data-vertical:h-4 data-vertical:self-center"
          />
          <span className="text-sm font-medium">
            {page === "Settings" ? "Settings" : "Daily planner"}
          </span>
          {email && (
            <span className="ml-auto hidden truncate text-xs text-muted-foreground sm:inline">
              {email}
            </span>
          )}
          <Button
            className={email ? "" : "ml-auto"}
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={lock}
          >
            <Icon icon={LockKeyIcon} />
            Lock plan
          </Button>
        </header>
        <div className="planner mx-auto w-full max-w-6xl p-4 sm:p-6 lg:p-8">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
export function Settings({
  minutes,
  change,
  user,
  localVaultExists,
  onImported,
}: {
  minutes: number
  change: (n: number) => Promise<boolean>
  user: UserProfile
  localVaultExists: boolean
  onImported: () => Promise<void>
}) {
  const [message, setMessage] = useState("")
  const [saving, setSaving] = useState(false)
  return (
    <div className="grid max-w-2xl gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>Study plan</CardTitle>
          <CardDescription>
            Choose the starting duration for new items. Existing items stay the
            same.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid justify-items-start gap-4"
            onSubmit={async (e) => {
              e.preventDefault()
              const n = Number(new FormData(e.currentTarget).get("minutes"))
              setSaving(true)
              try {
                const ok = await change(n)
                setMessage(
                  ok
                    ? "Saved to your Dossier account."
                    : "Could not save settings. Try again."
                )
              } finally {
                setSaving(false)
              }
            }}
          >
            <label className="grid gap-2 text-sm font-medium">
              Default minutes
              <Input
                key={minutes}
                type="number"
                min={1}
                max={1440}
                name="minutes"
                required
                defaultValue={String(minutes)}
                onChange={() => setMessage("")}
              />
            </label>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save settings"}
            </Button>
            <span role="status" className="text-sm text-muted-foreground">
              {message}
            </span>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Account and sync</CardTitle>
          <CardDescription>
            Your plan is stored in Dossier and synced across your devices.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm text-muted-foreground">
          <p>Signed in as {user.email}</p>
          <p>Dates follow your timezone: {user.timezone}</p>
          <p>
            Changes save to the server with a revision check, so an edit from
            another device is shown as a conflict instead of being overwritten.
          </p>
        </CardContent>
      </Card>
      <ImportPlan localVaultExists={localVaultExists} onImported={onImported} />
      <Card>
        <CardHeader>
          <CardTitle>Privacy and storage</CardTitle>
          <CardDescription>
            Dossier is private to your Cloudflare Access account. The old
            browser-encrypted plan is left untouched until you choose to import
            it.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Lock the plan before stepping away. Your browser session stays signed
          in through Cloudflare Access. Importing a local plan never sends your
          password or key, and the original encrypted copy stays in this
          browser.
        </CardContent>
      </Card>
    </div>
  )
}
