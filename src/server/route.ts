import { authenticate, type Session } from "./auth"
import { errorResponse, HttpError, json, logServerError } from "./errors"

export async function routeSession(
  context: unknown,
  request: Request
): Promise<Session> {
  const session = (context as { session?: Session } | undefined)?.session
  if (session) return session
  return authenticate(request)
}

export function routeError(error: unknown) {
  if (error instanceof HttpError) return errorResponse(error)
  logServerError(error)
  return json(
    { error: "internal_error", message: "The request could not be completed." },
    500
  )
}
