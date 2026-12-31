import { createMiddleware, createStart } from "@tanstack/react-start"
import { authenticate } from "@/server/auth"
import { errorResponse, HttpError, json, logServerError } from "@/server/errors"

const authMiddleware = createMiddleware({ type: "request" }).server(
  async ({ request, next }) => {
    try {
      const session = await authenticate(request)
      return next({ context: { session } })
    } catch (error) {
      if (error instanceof HttpError) return errorResponse(error)
      logServerError(error)
      return json(
        {
          error: "internal_error",
          message: "The request could not be completed.",
        },
        500
      )
    }
  }
)

export const startInstance = createStart(() => ({
  requestMiddleware: [authMiddleware],
}))
