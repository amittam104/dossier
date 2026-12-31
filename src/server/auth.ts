import { and, eq } from "drizzle-orm"
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1"
import { createRemoteJWKSet, jwtVerify } from "jose"
import * as schema from "@/db/schema"
import { users } from "@/db/schema"
import { getD1, getRuntimeEnv } from "./env"
import { HttpError } from "./errors"

export type Db = DrizzleD1Database<typeof schema>

export type UserProfile = {
  id: string
  email: string
  displayName: string
  timezone: string
  defaultStudyMinutes: number
}

export type Session = {
  db: Db
  d1: D1Database
  user: UserProfile
}

type AuthIdentity = {
  issuer: string
  subject: string
  email: string
  displayName: string
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

function normalizeTeamDomain(raw: string, request: Request) {
  const value = raw.trim().replace(/\/+$/, "")
  if (!value)
    throw new HttpError(
      403,
      "auth_not_configured",
      "Access is not configured for this environment."
    )
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new HttpError(
      403,
      "auth_not_configured",
      "Access is not configured for this environment."
    )
  }
  const requestHost = new URL(request.url).hostname
  const localHost = requestHost === "localhost" || requestHost === "127.0.0.1"
  if (url.protocol !== "https:" && !(localHost && url.protocol === "http:"))
    throw new HttpError(
      403,
      "auth_not_configured",
      "Access is not configured for this environment."
    )
  if (url.pathname !== "/" && url.pathname !== "")
    throw new HttpError(
      403,
      "auth_not_configured",
      "Access is not configured for this environment."
    )
  return url.origin
}

function getJwks(teamDomain: string) {
  const existing = jwksCache.get(teamDomain)
  if (existing) return existing
  const jwks = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", teamDomain))
  jwksCache.set(teamDomain, jwks)
  return jwks
}

async function resolveIdentity(request: Request): Promise<AuthIdentity> {
  const env = getRuntimeEnv()
  if (import.meta.env.DEV) {
    const email =
      env.ACCESS_ALLOWED_EMAIL?.trim().toLowerCase() || "local@dossier.test"
    return {
      issuer: "local-dev",
      subject: "local-dev-user",
      email,
      displayName: "Local dev",
    }
  }
  const teamDomain = normalizeTeamDomain(env.ACCESS_TEAM_DOMAIN ?? "", request)
  const audience = env.ACCESS_AUD?.trim()
  const allowedEmail = env.ACCESS_ALLOWED_EMAIL?.trim().toLowerCase()
  if (!audience || !allowedEmail)
    throw new HttpError(
      403,
      "auth_not_configured",
      "Access is not configured for this environment."
    )
  const token = request.headers.get("cf-access-jwt-assertion")
  if (!token)
    throw new HttpError(
      401,
      "access_token_missing",
      "Sign in through Cloudflare Access to continue."
    )
  try {
    const { payload } = await jwtVerify(token, getJwks(teamDomain), {
      issuer: teamDomain,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "sub", "email", "aud", "iss"],
    })
    const email =
      typeof payload.email === "string"
        ? payload.email.trim().toLowerCase()
        : ""
    const subject = typeof payload.sub === "string" ? payload.sub.trim() : ""
    if (!email || !subject || email !== allowedEmail)
      throw new HttpError(
        403,
        "access_denied",
        "This account is not allowed to use Dossier."
      )
    const name =
      typeof payload.name === "string" && payload.name.trim()
        ? payload.name.trim()
        : email
    return { issuer: teamDomain, subject, email, displayName: name }
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(
      403,
      "access_token_invalid",
      "Cloudflare Access could not be verified."
    )
  }
}

async function ensureUser(
  db: Db,
  identity: AuthIdentity
): Promise<UserProfile> {
  const find = () =>
    db
      .select()
      .from(users)
      .where(
        and(
          eq(users.accessIssuer, identity.issuer),
          eq(users.accessSubject, identity.subject)
        )
      )
      .limit(1)

  const existing = await find()
  let row = existing.at(0)
  if (!row) {
    const now = new Date().toISOString()
    await db
      .insert(users)
      .values({
        id: crypto.randomUUID(),
        accessIssuer: identity.issuer,
        accessSubject: identity.subject,
        email: identity.email,
        displayName: identity.displayName,
        timezone: "UTC",
        defaultStudyMinutes: 30,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .run()
    const created = await find()
    row = created.at(0)
  }
  if (!row) throw new Error("Could not load the user profile")
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName ?? row.email,
    timezone: row.timezone,
    defaultStudyMinutes: row.defaultStudyMinutes,
  }
}

export async function authenticate(request: Request): Promise<Session> {
  const env = getRuntimeEnv()
  const identity = await resolveIdentity(request)
  const d1 = getD1(env)
  const db = drizzle(d1, { schema })
  const user = await ensureUser(db, identity)
  return { db, d1, user }
}
