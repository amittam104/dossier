import {
  foreignKey,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    accessIssuer: text("access_issuer").notNull(),
    accessSubject: text("access_subject").notNull(),
    email: text("email").notNull(),
    displayName: text("display_name"),
    timezone: text("timezone").notNull().default("UTC"),
    defaultStudyMinutes: integer("default_study_minutes").notNull().default(30),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("users_access_identity_unique").on(
      table.accessIssuer,
      table.accessSubject
    ),
  ]
)

export const topics = sqliteTable(
  "topics",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentTopicId: text("parent_topic_id"),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    archivedAt: text("archived_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("topics_id_user_unique").on(table.id, table.userId),
    index("topics_user_idx").on(table.userId),
  ]
)

export const planItems = sqliteTable(
  "plan_items",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    topicId: text("topic_id").notNull(),
    title: text("title").notNull(),
    plannedDate: text("planned_date").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    notes: text("notes").notNull().default(""),
    status: text("status").notNull().default("open"),
    completedAt: text("completed_at"),
    sortOrder: integer("sort_order").notNull().default(0),
    revision: integer("revision").notNull().default(1),
    archivedAt: text("archived_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("plan_items_id_user_unique").on(table.id, table.userId),
    index("plan_items_user_date_idx").on(table.userId, table.plannedDate),
    foreignKey({
      columns: [table.topicId, table.userId],
      foreignColumns: [topics.id, topics.userId],
      name: "plan_items_topic_owner_fk",
    }).onDelete("restrict"),
  ]
)

export const planItemHistory = sqliteTable(
  "plan_item_history",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    itemId: text("item_id").notNull(),
    revision: integer("revision").notNull(),
    action: text("action").notNull(),
    snapshot: text("snapshot").notNull(),
    occurredAt: text("occurred_at"),
    actor: text("actor").notNull(),
    requestId: text("request_id").notNull(),
  },
  (table) => [
    index("plan_item_history_item_idx").on(table.itemId),
    index("plan_item_history_user_item_idx").on(table.userId, table.itemId),
    uniqueIndex("plan_item_history_item_request_unique").on(
      table.itemId,
      table.requestId
    ),
    uniqueIndex("plan_item_history_item_revision_unique").on(
      table.itemId,
      table.revision
    ),
    foreignKey({
      columns: [table.itemId, table.userId],
      foreignColumns: [planItems.id, planItems.userId],
      name: "plan_item_history_item_owner_fk",
    }).onDelete("cascade"),
  ]
)
