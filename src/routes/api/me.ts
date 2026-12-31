import { createFileRoute } from "@tanstack/react-router"
import { assertSameOrigin, json, readJson } from "@/server/errors"
import { updateProfile } from "@/server/plan"
import { routeError, routeSession } from "@/server/route"

export const Route = createFileRoute("/api/me")({
  server: {
    handlers: {
      GET: async ({ context, request }) => {
        try {
          const session = await routeSession(context, request)
          return json({ user: session.user })
        } catch (error) {
          return routeError(error)
        }
      },
      PATCH: async ({ context, request }) => {
        try {
          assertSameOrigin(request)
          const session = await routeSession(context, request)
          const body = await readJson(request)
          const user = await updateProfile(session.db, session.user.id, body)
          return json({ user })
        } catch (error) {
          return routeError(error)
        }
      },
    },
  },
})
