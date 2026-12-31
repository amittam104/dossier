import { env as workerEnv } from "cloudflare:workers"

export type RuntimeEnv = {
  DB?: D1Database
  ACCESS_TEAM_DOMAIN?: string
  ACCESS_AUD?: string
  ACCESS_ALLOWED_EMAIL?: string
}

export function getRuntimeEnv() {
  return workerEnv as unknown as RuntimeEnv
}

export function getD1(env: RuntimeEnv) {
  if (!env.DB) throw new Error("D1 binding is not configured")
  return env.DB
}
