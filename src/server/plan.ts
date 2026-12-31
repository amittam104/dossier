import { and, asc, eq, isNull } from "drizzle-orm"
import { planItemHistory, planItems, users } from "@/db/schema"
import { isUuid, isValidDateKey, isValidTimeZone } from "@/lib/plan"
import type { Db, UserProfile } from "./auth"
import { HttpError } from "./errors"

type Snapshot = {
  title: string
  plannedDate: string
  durationMinutes: number
  notes: string
  status: "open" | "completed"
  completedAt: string | null | "unknown"
  unknownFields?: string[]
}

export type HistoryDto = {
  id: string
  revision: number
  action: string
  actor: string
  at: string | null
  title: string
  date: string
  minutes: number
  notes: string
  done: boolean
  completedAt: string | null | "unknown"
  unknownFields: string[]
}

export type ItemDto = {
  id: string
  title: string
  date: string
  minutes: number
  notes: string
  done: boolean
  revision: number
  history: HistoryDto[]
}

const MAX_TITLE = 120
const MAX_NOTES = 1200
const IMPORT_MAX_TITLE = 500
const IMPORT_MAX_NOTES = 20000
const IMPORT_MAX_ITEMS = 250
const IMPORT_MAX_HISTORY = 2000

function parseSnapshot(
  raw: string,
  fallback: {
    title: string
    date: string
    minutes: number
    notes: string
    done: boolean
  }
): Snapshot {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    value = null
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    return {
      title: fallback.title,
      plannedDate: fallback.date,
      durationMinutes: fallback.minutes,
      notes: fallback.notes,
      status: fallback.done ? "completed" : "open",
      completedAt: fallback.done ? "unknown" : null,
    }
  const record = value as Record<string, unknown>
  const status =
    record.status === "completed" || record.status === "open"
      ? record.status
      : fallback.done
        ? "completed"
        : "open"
  return {
    title:
      typeof record.title === "string" && record.title
        ? record.title
        : fallback.title,
    plannedDate:
      typeof record.plannedDate === "string" &&
      isValidDateKey(record.plannedDate)
        ? record.plannedDate
        : fallback.date,
    durationMinutes:
      typeof record.durationMinutes === "number" &&
      Number.isInteger(record.durationMinutes) &&
      record.durationMinutes >= 1 &&
      record.durationMinutes <= 1440
        ? record.durationMinutes
        : fallback.minutes,
    notes: typeof record.notes === "string" ? record.notes : fallback.notes,
    status,
    completedAt:
      record.completedAt === "unknown"
        ? "unknown"
        : typeof record.completedAt === "string"
          ? record.completedAt
          : null,
    unknownFields: Array.isArray(record.unknownFields)
      ? record.unknownFields.filter((v): v is string => typeof v === "string")
      : undefined,
  }
}

function toItemDto(
  item: typeof planItems.$inferSelect,
  history: Array<typeof planItemHistory.$inferSelect>
): ItemDto {
  const fallback = {
    title: item.title,
    date: item.plannedDate,
    minutes: item.durationMinutes,
    notes: item.notes,
    done: item.status === "completed",
  }
  return {
    id: item.id,
    title: item.title,
    date: item.plannedDate,
    minutes: item.durationMinutes,
    notes: item.notes,
    done: item.status === "completed",
    revision: item.revision,
    history: history
      .slice()
      .sort((a, b) => a.revision - b.revision)
      .map((entry) => {
        const snapshot = parseSnapshot(entry.snapshot, fallback)
        return {
          id: entry.id,
          revision: entry.revision,
          action: entry.action,
          actor: entry.actor,
          at: entry.occurredAt,
          title: snapshot.title,
          date: snapshot.plannedDate,
          minutes: snapshot.durationMinutes,
          notes: snapshot.notes,
          done: snapshot.status === "completed",
          completedAt: snapshot.completedAt,
          unknownFields: snapshot.unknownFields ?? [],
        }
      }),
  }
}

function snapshotMatchesState(
  snapshot: Snapshot,
  state: {
    title: string
    date: string
    minutes: number
    notes: string
    done: boolean
  }
) {
  return (
    snapshot.title === state.title &&
    snapshot.plannedDate === state.date &&
    snapshot.durationMinutes === state.minutes &&
    snapshot.notes === state.notes &&
    (snapshot.status === "completed") === state.done
  )
}

function snapshotKey(snapshot: Snapshot) {
  return JSON.stringify({
    title: snapshot.title,
    plannedDate: snapshot.plannedDate,
    durationMinutes: snapshot.durationMinutes,
    notes: snapshot.notes,
    status: snapshot.status,
    completedAt: snapshot.completedAt,
    unknownFields: snapshot.unknownFields ?? [],
  })
}

async function replayCreate(
  db: Db,
  userId: string,
  itemId: string,
  requestId: string,
  desired: {
    title: string
    date: string
    minutes: number
    notes: string
    done: boolean
  }
): Promise<ItemDto | undefined> {
  const rows = await db
    .select()
    .from(planItemHistory)
    .where(
      and(
        eq(planItemHistory.userId, userId),
        eq(planItemHistory.itemId, itemId),
        eq(planItemHistory.requestId, requestId)
      )
    )
    .limit(1)
  const row = rows.at(0)
  if (!row) return undefined
  const existing = await loadItem(db, userId, itemId)
  if (!existing)
    throw new HttpError(409, "conflict", "This item ID is already in use.")
  const snapshot = parseSnapshot(row.snapshot, existing)
  if (snapshotMatchesState(snapshot, desired)) return existing
  throw new HttpError(
    409,
    "conflict",
    "This save was already applied with different details. Review the latest version.",
    { item: existing }
  )
}

async function replayUpdate(
  db: Db,
  userId: string,
  itemId: string,
  requestId: string,
  desired: {
    title: string
    date: string
    minutes: number
    notes: string
    done: boolean
  }
): Promise<ItemDto | undefined> {
  const rows = await db
    .select()
    .from(planItemHistory)
    .where(
      and(
        eq(planItemHistory.userId, userId),
        eq(planItemHistory.itemId, itemId),
        eq(planItemHistory.requestId, requestId)
      )
    )
    .limit(1)
  const row = rows.at(0)
  if (!row) return undefined
  const current = await loadItem(db, userId, itemId)
  if (!current) throw new HttpError(404, "not_found", "Item not found.")
  const snapshot = parseSnapshot(row.snapshot, current)
  if (snapshotMatchesState(snapshot, desired)) return current
  throw new HttpError(
    409,
    "conflict",
    "This save was already applied with different details. Review the latest version.",
    { item: current }
  )
}

async function itemIdExists(db: Db, itemId: string) {
  const rows = await db
    .select({ id: planItems.id })
    .from(planItems)
    .where(eq(planItems.id, itemId))
    .limit(1)
  return Boolean(rows.at(0))
}

async function loadItem(db: Db, userId: string, itemId: string) {
  const rows = await db
    .select()
    .from(planItems)
    .where(and(eq(planItems.id, itemId), eq(planItems.userId, userId)))
    .limit(1)
  const item = rows.at(0)
  if (!item) return undefined
  const history = await db
    .select()
    .from(planItemHistory)
    .where(
      and(
        eq(planItemHistory.itemId, itemId),
        eq(planItemHistory.userId, userId)
      )
    )
    .orderBy(asc(planItemHistory.revision))
  return toItemDto(item, history)
}

export async function listPlan(db: Db, userId: string): Promise<ItemDto[]> {
  const itemRows = await db
    .select()
    .from(planItems)
    .where(and(eq(planItems.userId, userId), isNull(planItems.archivedAt)))
    .orderBy(
      asc(planItems.plannedDate),
      asc(planItems.sortOrder),
      asc(planItems.createdAt)
    )
  const historyRows = await db
    .select()
    .from(planItemHistory)
    .where(eq(planItemHistory.userId, userId))
    .orderBy(asc(planItemHistory.revision))
  const grouped = new Map<string, Array<typeof planItemHistory.$inferSelect>>()
  for (const row of historyRows) {
    const list = grouped.get(row.itemId)
    if (list) list.push(row)
    else grouped.set(row.itemId, [row])
  }
  return itemRows.map((item) => toItemDto(item, grouped.get(item.id) ?? []))
}

function requireUuid(value: unknown, field: string) {
  if (typeof value !== "string" || !isUuid(value))
    throw new HttpError(400, "invalid_field", `${field} must be a UUID.`)
  return value
}

function requireText(
  value: unknown,
  field: string,
  max: number,
  options: { trim?: boolean; allowEmpty?: boolean } = {}
) {
  if (typeof value !== "string")
    throw new HttpError(400, "invalid_field", `${field} must be text.`)
  const result = options.trim ? value.trim() : value
  if (!options.allowEmpty && !result.trim())
    throw new HttpError(400, "invalid_field", `${field} is required.`)
  if (result.length > max)
    throw new HttpError(
      400,
      "invalid_field",
      `${field} must be ${max} characters or fewer.`
    )
  return result
}

function requireMinutes(value: unknown, field: string) {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 1440
  )
    throw new HttpError(
      400,
      "invalid_field",
      `${field} must be between 1 and 1440 minutes.`
    )
  return value
}

function requireDate(value: unknown, field: string) {
  if (typeof value !== "string" || !isValidDateKey(value))
    throw new HttpError(400, "invalid_field", `${field} must be a valid date.`)
  return value
}

export async function createItem(
  db: Db,
  d1: D1Database,
  userId: string,
  body: Record<string, unknown>
): Promise<ItemDto> {
  const requestId = requireUuid(body.requestId, "requestId")
  const id = requireUuid(body.id, "id")
  const title = requireText(body.title, "title", MAX_TITLE, { trim: true })
  const date = requireDate(body.date, "date")
  const minutes = requireMinutes(body.minutes, "minutes")
  const notes = requireText(body.notes ?? "", "notes", MAX_NOTES, {
    trim: true,
    allowEmpty: true,
  })

  const desired = { title, date, minutes, notes, done: false }
  const replayed = await replayCreate(db, userId, id, requestId, desired)
  if (replayed) return replayed
  const existingItem = await loadItem(db, userId, id)
  if (existingItem)
    throw new HttpError(
      409,
      "conflict",
      "This item already exists on another device.",
      { item: existingItem }
    )

  const topicId = crypto.randomUUID()
  const historyId = crypto.randomUUID()
  const now = new Date().toISOString()
  const snapshot: Snapshot = {
    title,
    plannedDate: date,
    durationMinutes: minutes,
    notes,
    status: "open",
    completedAt: null,
  }
  try {
    await d1.batch([
      d1
        .prepare(
          "INSERT INTO topics (id, user_id, parent_topic_id, title, description, archived_at, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, NULL, ?, ?)"
        )
        .bind(topicId, userId, title, notes, now, now),
      d1
        .prepare(
          "INSERT INTO plan_items (id, user_id, topic_id, title, planned_date, duration_minutes, notes, status, completed_at, sort_order, revision, archived_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', NULL, 0, 1, NULL, ?, ?)"
        )
        .bind(id, userId, topicId, title, date, minutes, notes, now, now),
      d1
        .prepare(
          "INSERT INTO plan_item_history (id, user_id, item_id, revision, action, snapshot, occurred_at, actor, request_id) VALUES (?, ?, ?, 1, 'created', ?, ?, ?, ?)"
        )
        .bind(
          historyId,
          userId,
          id,
          JSON.stringify(snapshot),
          now,
          userId,
          requestId
        ),
    ])
  } catch (error) {
    const replayAfterRace = await replayCreate(
      db,
      userId,
      id,
      requestId,
      desired
    )
    if (replayAfterRace) return replayAfterRace
    const raced = await loadItem(db, userId, id)
    if (raced)
      throw new HttpError(
        409,
        "conflict",
        "This item already exists on another device.",
        { item: raced }
      )
    if (await itemIdExists(db, id))
      throw new HttpError(409, "conflict", "This item ID is already in use.")
    throw error
  }
  const created = await loadItem(db, userId, id)
  if (!created) throw new Error("Could not load the created item")
  return created
}

export async function updateItem(
  db: Db,
  d1: D1Database,
  userId: string,
  itemId: string,
  body: Record<string, unknown>
): Promise<ItemDto> {
  if (!isUuid(itemId))
    throw new HttpError(400, "invalid_field", "Item id must be a UUID.")
  const requestId = requireUuid(body.requestId, "requestId")
  const expectedRevision = body.expectedRevision
  if (
    typeof expectedRevision !== "number" ||
    !Number.isInteger(expectedRevision) ||
    expectedRevision < 1
  )
    throw new HttpError(
      400,
      "invalid_field",
      "expectedRevision must be a positive integer."
    )
  const title = requireText(body.title, "title", MAX_TITLE, { trim: true })
  const date = requireDate(body.date, "date")
  const minutes = requireMinutes(body.minutes, "minutes")
  const notes = requireText(body.notes ?? "", "notes", MAX_NOTES, {
    trim: true,
    allowEmpty: true,
  })
  if (typeof body.done !== "boolean")
    throw new HttpError(400, "invalid_field", "done must be true or false.")
  const done = body.done

  const desired = { title, date, minutes, notes, done }
  const replayed = await replayUpdate(db, userId, itemId, requestId, desired)
  if (replayed) return replayed

  const existingRows = await db
    .select()
    .from(planItems)
    .where(
      and(
        eq(planItems.id, itemId),
        eq(planItems.userId, userId),
        isNull(planItems.archivedAt)
      )
    )
    .limit(1)
  const existing = existingRows.at(0)
  if (!existing) throw new HttpError(404, "not_found", "Item not found.")
  if (existing.revision !== expectedRevision) {
    const current = await loadItem(db, userId, itemId)
    throw new HttpError(
      409,
      "conflict",
      "This item changed on another device. Review the latest version.",
      { item: current }
    )
  }

  const previousStatus = existing.status === "completed" ? "completed" : "open"
  const nextStatus = done ? "completed" : "open"
  const now = new Date().toISOString()
  const completedAt =
    nextStatus === "completed"
      ? previousStatus === "completed"
        ? existing.completedAt
        : now
      : null
  const action =
    previousStatus !== nextStatus
      ? nextStatus === "completed"
        ? "completed"
        : "reopened"
      : existing.plannedDate !== date
        ? "rescheduled"
        : "edited"
  const nextRevision = expectedRevision + 1
  const snapshot: Snapshot = {
    title,
    plannedDate: date,
    durationMinutes: minutes,
    notes,
    status: nextStatus,
    completedAt:
      nextStatus === "completed" && completedAt === null
        ? "unknown"
        : completedAt,
  }
  const historyId = crypto.randomUUID()

  let results: D1Result[]
  try {
    results = await d1.batch([
      d1
        .prepare(
          "INSERT INTO plan_item_history (id, user_id, item_id, revision, action, snapshot, occurred_at, actor, request_id) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? FROM plan_items WHERE id = ? AND user_id = ? AND revision = ?"
        )
        .bind(
          historyId,
          userId,
          itemId,
          nextRevision,
          action,
          JSON.stringify(snapshot),
          now,
          userId,
          requestId,
          itemId,
          userId,
          expectedRevision
        ),
      d1
        .prepare(
          "UPDATE plan_items SET title = ?, planned_date = ?, duration_minutes = ?, notes = ?, status = ?, completed_at = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND user_id = ? AND revision = ? RETURNING id"
        )
        .bind(
          title,
          date,
          minutes,
          notes,
          nextStatus,
          completedAt,
          now,
          itemId,
          userId,
          expectedRevision
        ),
      d1
        .prepare(
          "UPDATE topics SET title = ?, description = ?, updated_at = ? WHERE id = ? AND user_id = ? AND EXISTS (SELECT 1 FROM plan_item_history WHERE id = ? AND item_id = ? AND user_id = ?)"
        )
        .bind(
          title,
          notes,
          now,
          existing.topicId,
          userId,
          historyId,
          itemId,
          userId
        ),
    ])
  } catch (error) {
    const replayAfterRace = await replayUpdate(
      db,
      userId,
      itemId,
      requestId,
      desired
    )
    if (replayAfterRace) return replayAfterRace
    throw error
  }

  const updated = results[1]?.results?.length === 1
  if (!updated) {
    const replayAfterRace = await replayUpdate(
      db,
      userId,
      itemId,
      requestId,
      desired
    )
    if (replayAfterRace) return replayAfterRace
    const current = await loadItem(db, userId, itemId)
    throw new HttpError(
      409,
      "conflict",
      "This item changed on another device. Review the latest version.",
      { item: current }
    )
  }
  const saved = await loadItem(db, userId, itemId)
  if (!saved) throw new Error("Could not load the updated item")
  return saved
}

type NormalizedHistory = {
  title: string
  date: string
  minutes: number
  notes: string
  done: boolean
  at: string | null
  unknownFields: string[]
}

type NormalizedImportItem = {
  id: string
  title: string
  date: string
  minutes: number
  notes: string
  done: boolean
  history: NormalizedHistory[]
  revision: number
  rows: Array<{
    revision: number
    action: string
    actor: string
    occurredAt: string | null
    snapshot: Snapshot
    requestId: string
  }>
}

function isValidTimestamp(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 64 &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
      value
    ) &&
    !Number.isNaN(Date.parse(value))
  )
}

function normalizeImportHistory(
  raw: unknown,
  fallback: {
    title: string
    date: string
    minutes: number
    notes: string
    done: boolean
  }
): NormalizedHistory {
  const record =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {}
  const unknownFields: string[] = []
  let title = fallback.title
  if (typeof record.title === "string" && record.title.trim()) {
    if (record.title.length <= IMPORT_MAX_TITLE) title = record.title
    else unknownFields.push("title")
  } else unknownFields.push("title")
  let date = fallback.date
  if (typeof record.date === "string" && isValidDateKey(record.date))
    date = record.date
  else unknownFields.push("date")
  let minutes = fallback.minutes
  if (
    typeof record.minutes === "number" &&
    Number.isInteger(record.minutes) &&
    record.minutes >= 1 &&
    record.minutes <= 1440
  )
    minutes = record.minutes
  else unknownFields.push("minutes")
  let notes = fallback.notes
  if (typeof record.notes === "string") {
    if (record.notes.length <= IMPORT_MAX_NOTES) notes = record.notes
    else unknownFields.push("notes")
  } else unknownFields.push("notes")
  let done = fallback.done
  if (typeof record.done === "boolean") done = record.done
  else unknownFields.push("done")
  let at: string | null = null
  if (isValidTimestamp(record.at)) at = new Date(record.at).toISOString()
  else unknownFields.push("occurredAt")
  return { title, date, minutes, notes, done, at, unknownFields }
}

function normalizeImportItem(
  raw: unknown,
  userId: string
): NormalizedImportItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  if (typeof record.id !== "string" || !isUuid(record.id)) return null
  if (typeof record.title !== "string" || !record.title.trim()) return null
  if (record.title.length > IMPORT_MAX_TITLE) return null
  if (typeof record.date !== "string" || !isValidDateKey(record.date))
    return null
  if (
    typeof record.minutes !== "number" ||
    !Number.isInteger(record.minutes) ||
    record.minutes < 1 ||
    record.minutes > 1440
  )
    return null
  if (
    typeof record.notes !== "string" ||
    record.notes.length > IMPORT_MAX_NOTES
  )
    return null
  if (typeof record.done !== "boolean") return null
  const historyRaw = record.history
  if (historyRaw !== undefined && !Array.isArray(historyRaw)) return null
  const historyList = Array.isArray(historyRaw) ? historyRaw : []
  if (historyList.length > IMPORT_MAX_HISTORY) return null
  const fallback = {
    title: record.title,
    date: record.date,
    minutes: record.minutes,
    notes: record.notes,
    done: record.done,
  }
  const history = historyList.map((entry) =>
    normalizeImportHistory(entry, fallback)
  )
  const now = new Date().toISOString()
  const rows: NormalizedImportItem["rows"] = history.map((entry, index) => {
    const revision = index + 1
    const unknownFields = [...entry.unknownFields]
    if (entry.done) unknownFields.push("completedAt")
    return {
      revision,
      action: "unknown",
      actor: "unknown",
      occurredAt: entry.at,
      snapshot: {
        title: entry.title,
        plannedDate: entry.date,
        durationMinutes: entry.minutes,
        notes: entry.notes,
        status: entry.done ? "completed" : "open",
        completedAt: entry.done ? "unknown" : null,
        unknownFields: Array.from(new Set(unknownFields)),
      },
      requestId: `import:${record.id}:${revision}`,
    }
  })
  const currentSnapshot: Snapshot = {
    title: record.title,
    plannedDate: record.date,
    durationMinutes: record.minutes,
    notes: record.notes,
    status: record.done ? "completed" : "open",
    completedAt: record.done ? "unknown" : null,
    unknownFields: record.done ? ["completedAt"] : [],
  }
  const last = history.at(-1)
  const matchesCurrent =
    last !== undefined &&
    last.title === record.title &&
    last.date === record.date &&
    last.minutes === record.minutes &&
    last.notes === record.notes &&
    last.done === record.done
  if (rows.length === 0) {
    rows.push({
      revision: 1,
      action: "unknown",
      actor: "unknown",
      occurredAt: null,
      snapshot: {
        ...currentSnapshot,
        unknownFields: Array.from(
          new Set([
            ...(currentSnapshot.unknownFields ?? []),
            "action",
            "actor",
            "occurredAt",
          ])
        ),
      },
      requestId: `import:${record.id}:1`,
    })
  } else if (!matchesCurrent) {
    const revision = rows.length + 1
    rows.push({
      revision,
      action: "imported",
      actor: userId,
      occurredAt: now,
      snapshot: currentSnapshot,
      requestId: `import:${record.id}:${revision}`,
    })
  }
  return {
    id: record.id,
    title: record.title,
    date: record.date,
    minutes: record.minutes,
    notes: record.notes,
    done: record.done,
    history,
    revision: rows.length,
    rows,
  }
}

export async function importItems(
  db: Db,
  d1: D1Database,
  userId: string,
  body: Record<string, unknown>
): Promise<{
  imported: number
  importedHistory: number
  skippedExisting: number
  skippedConflict: number
  invalid: number
}> {
  requireUuid(body.requestId, "requestId")
  if (!Array.isArray(body.items))
    throw new HttpError(400, "invalid_field", "items must be an array.")
  if (body.items.length > IMPORT_MAX_ITEMS)
    throw new HttpError(
      400,
      "too_many_items",
      `Import supports at most ${IMPORT_MAX_ITEMS} items at a time.`
    )
  const defaultMinutes =
    body.defaultMinutes === undefined
      ? undefined
      : requireMinutes(body.defaultMinutes, "defaultMinutes")

  const counts = {
    imported: 0,
    importedHistory: 0,
    skippedExisting: 0,
    skippedConflict: 0,
    invalid: 0,
  }
  const now = new Date().toISOString()

  for (const raw of body.items) {
    const item = normalizeImportItem(raw, userId)
    if (!item) {
      counts.invalid += 1
      continue
    }
    const existingRows = await db
      .select()
      .from(planItems)
      .where(and(eq(planItems.id, item.id), eq(planItems.userId, userId)))
      .limit(1)
    const existing = existingRows.at(0)
    if (existing) {
      const historyRows = await db
        .select()
        .from(planItemHistory)
        .where(
          and(
            eq(planItemHistory.itemId, item.id),
            eq(planItemHistory.userId, userId)
          )
        )
        .orderBy(asc(planItemHistory.revision))
      const currentMatches =
        existing.title === item.title &&
        existing.plannedDate === item.date &&
        existing.durationMinutes === item.minutes &&
        existing.notes === item.notes &&
        (existing.status === "completed") === item.done
      const existingFallback = {
        title: existing.title,
        date: existing.plannedDate,
        minutes: existing.durationMinutes,
        notes: existing.notes,
        done: existing.status === "completed",
      }
      const existingKeys = historyRows.map((row) =>
        snapshotKey(parseSnapshot(row.snapshot, existingFallback))
      )
      const incomingKeys = item.rows.map((row) => snapshotKey(row.snapshot))
      if (
        currentMatches &&
        existing.revision === item.rows.length &&
        existingKeys.length === incomingKeys.length &&
        existingKeys.every((key, index) => key === incomingKeys[index])
      )
        counts.skippedExisting += 1
      else counts.skippedConflict += 1
      continue
    }

    const topicId = crypto.randomUUID()
    const occurred = item.rows
      .map((row) => row.occurredAt)
      .filter((value): value is string => Boolean(value))
      .sort()
    const createdAt = occurred[0] ?? now
    const updatedAt = occurred[occurred.length - 1] ?? now
    const statements = [
      d1
        .prepare(
          "INSERT INTO topics (id, user_id, parent_topic_id, title, description, archived_at, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, NULL, ?, ?)"
        )
        .bind(topicId, userId, item.title, item.notes, createdAt, updatedAt),
      d1
        .prepare(
          "INSERT INTO plan_items (id, user_id, topic_id, title, planned_date, duration_minutes, notes, status, completed_at, sort_order, revision, archived_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, NULL, ?, ?)"
        )
        .bind(
          item.id,
          userId,
          topicId,
          item.title,
          item.date,
          item.minutes,
          item.notes,
          item.done ? "completed" : "open",
          item.revision,
          createdAt,
          updatedAt
        ),
      ...item.rows.map((row) =>
        d1
          .prepare(
            "INSERT INTO plan_item_history (id, user_id, item_id, revision, action, snapshot, occurred_at, actor, request_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
          )
          .bind(
            crypto.randomUUID(),
            userId,
            item.id,
            row.revision,
            row.action,
            JSON.stringify(row.snapshot),
            row.occurredAt,
            row.actor,
            row.requestId
          )
      ),
    ]
    try {
      await d1.batch(statements)
      counts.imported += 1
      counts.importedHistory += item.rows.length
    } catch (error) {
      if (await itemIdExists(db, item.id)) {
        counts.skippedConflict += 1
        continue
      }
      throw error
    }
  }

  if (defaultMinutes !== undefined) {
    await db
      .update(users)
      .set({ defaultStudyMinutes: defaultMinutes, updatedAt: now })
      .where(eq(users.id, userId))
      .run()
  }
  return counts
}

export async function updateProfile(
  db: Db,
  userId: string,
  body: Record<string, unknown>
): Promise<UserProfile> {
  const updates: { defaultStudyMinutes?: number; timezone?: string } = {}
  if (body.defaultStudyMinutes !== undefined)
    updates.defaultStudyMinutes = requireMinutes(
      body.defaultStudyMinutes,
      "defaultStudyMinutes"
    )
  if (body.timezone !== undefined) {
    if (typeof body.timezone !== "string" || !isValidTimeZone(body.timezone))
      throw new HttpError(
        400,
        "invalid_field",
        "timezone must be a valid IANA time zone."
      )
    if (body.timezone.length > 100)
      throw new HttpError(
        400,
        "invalid_field",
        "timezone must be 100 characters or fewer."
      )
    updates.timezone = body.timezone
  }
  if (Object.keys(updates).length === 0)
    throw new HttpError(400, "invalid_field", "No profile fields to update.")
  await db
    .update(users)
    .set({ ...updates, updatedAt: new Date().toISOString() })
    .where(eq(users.id, userId))
    .run()
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new Error("Could not load the user profile")
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName ?? row.email,
    timezone: row.timezone,
    defaultStudyMinutes: row.defaultStudyMinutes,
  }
}
