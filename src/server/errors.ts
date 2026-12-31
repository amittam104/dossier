export class HttpError extends Error {
  status: number
  code: string
  extra?: Record<string, unknown>

  constructor(
    status: number,
    code: string,
    message: string,
    extra?: Record<string, unknown>
  ) {
    super(message)
    this.name = "HttpError"
    this.status = status
    this.code = code
    this.extra = extra
  }
}

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  })
}

export function errorResponse(error: HttpError) {
  return json(
    { error: error.code, message: error.message, ...error.extra },
    error.status
  )
}

export async function readJson(
  request: Request
): Promise<Record<string, unknown>> {
  let value: unknown
  try {
    value = await request.json()
  } catch {
    throw new HttpError(400, "invalid_json", "Request body must be JSON.")
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new HttpError(400, "invalid_body", "Request body must be an object.")
  return value as Record<string, unknown>
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin")
  if (origin) {
    let originUrl: URL
    try {
      originUrl = new URL(origin)
    } catch {
      throw new HttpError(403, "cross_origin", "Request origin is not allowed.")
    }
    if (originUrl.origin !== new URL(request.url).origin)
      throw new HttpError(403, "cross_origin", "Request origin is not allowed.")
  }
  const site = request.headers.get("sec-fetch-site")
  if (site && site !== "same-origin" && site !== "same-site" && site !== "none")
    throw new HttpError(403, "cross_origin", "Request origin is not allowed.")
}
