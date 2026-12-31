interface D1Meta {
  duration?: number
  size_after?: number
  rows_read?: number
  rows_written?: number
  last_row_id?: number
  changed_db?: boolean
  changes?: number
  [key: string]: unknown
}

interface D1Result<T = unknown> {
  results: T[]
  success: boolean
  meta: D1Meta
  error?: string
}

interface D1Response {
  success: boolean
  meta: D1Meta
  error?: string
}

interface D1PreparedStatement {
  bind: (...values: unknown[]) => D1PreparedStatement
  first: <T = unknown>(colName?: string) => Promise<T | null>
  run: <T = unknown>() => Promise<D1Result<T>>
  all: <T = unknown>() => Promise<D1Result<T>>
  raw: <T = unknown[]>() => Promise<T[]>
}

interface D1Database {
  prepare: (query: string) => D1PreparedStatement
  batch: <T = unknown>(
    statements: D1PreparedStatement[]
  ) => Promise<D1Result<T>[]>
  exec: (query: string) => Promise<{ count: number; duration: number }>
  dump: () => Promise<ArrayBuffer>
}

declare module "cloudflare:workers" {
  export const env: Record<string, unknown>
}
