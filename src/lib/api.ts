import type { Item } from "./plan"

export type UserProfile = {
  id: string
  email: string
  displayName: string
  timezone: string
  defaultStudyMinutes: number
}

export type ImportItemPayload = {
  id: string
  title: string
  date: string
  minutes: number
  notes: string
  done: boolean
  history: Array<{
    title: string | null
    date: string | null
    minutes: number | null
    notes: string | null
    done: boolean | null
    at: string | null
  }>
}

export type ImportResult = {
  imported: number
  importedHistory: number
  skippedExisting: number
  skippedConflict: number
  invalid: number
}

export class ApiError extends Error {
  status: number
  code: string
  item?: Item

  constructor(status: number, code: string, message: string, item?: Item) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.code = code
    this.item = item
  }
}

async function request<T>(
  path: string,
  init?: RequestInit,
  retry = true
): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      ...init,
      headers: {
        accept: "application/json",
        ...(init?.body ? { "content-type": "application/json" } : {}),
        ...init?.headers,
      },
    })
  } catch (error) {
    if (retry) return request<T>(path, init, false)
    throw new ApiError(
      0,
      "network_error",
      "Could not reach Dossier. Check your connection and try again."
    )
  }
  const contentType = response.headers.get("content-type") ?? ""
  let data: Record<string, unknown> | null = null
  if (contentType.includes("application/json")) {
    try {
      data = (await response.json()) as Record<string, unknown>
    } catch {
      data = null
    }
  }
  if (!response.ok) {
    throw new ApiError(
      response.status,
      typeof data?.error === "string" ? data.error : "request_failed",
      typeof data?.message === "string"
        ? data.message
        : response.status === 401
          ? "Sign in through Cloudflare Access to continue."
          : "The request could not be completed.",
      data?.item as Item | undefined
    )
  }
  if (!data)
    throw new ApiError(
      response.status,
      "invalid_response",
      "Dossier returned an unexpected response. Reload and sign in again."
    )
  return data as T
}

export async function fetchMe() {
  return (await request<{ user: UserProfile }>("/api/me")).user
}

export async function fetchPlan() {
  return (await request<{ items: Array<Item> }>("/api/plan")).items
}

export async function updateMe(payload: {
  defaultStudyMinutes?: number
  timezone?: string
}) {
  const response = await request<{ user: UserProfile }>("/api/me", {
    method: "PATCH",
    body: JSON.stringify(payload),
  })
  return response.user
}

export async function createPlanItem(payload: {
  requestId: string
  id: string
  title: string
  date: string
  minutes: number
  notes: string
}) {
  const response = await request<{ item: Item }>("/api/plan", {
    method: "POST",
    body: JSON.stringify(payload),
  })
  return response.item
}

export async function updatePlanItem(
  id: string,
  payload: {
    requestId: string
    expectedRevision: number
    title: string
    date: string
    minutes: number
    notes: string
    done: boolean
  }
) {
  const response = await request<{ item: Item }>(
    `/api/plan/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  )
  return response.item
}

export async function importPlan(payload: {
  requestId: string
  items: Array<ImportItemPayload>
  defaultMinutes?: number
}) {
  return request<ImportResult>("/api/import", {
    method: "POST",
    body: JSON.stringify(payload),
  })
}
