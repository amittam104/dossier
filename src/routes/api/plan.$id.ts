import { createFileRoute } from "@tanstack/react-router"
import { assertSameOrigin, json, readJson } from "@/server/errors"
import { updateItem } from "@/server/plan"
import { routeError, routeSession } from "@/server/route"

export const Route = createFileRoute("/api/plan/$id")({
  server: {
    handlers: {
      PATCH: async ({ context, request, params }) => {
        try {
          assertSameOrigin(request)
          const session = await routeSession(context, request)
          const body = await readJson(request)
          const item = await updateItem(
            session.db,
            session.d1,
            session.user.id,
            params.id,
            body
          )
          return json({ item })
        } catch (error) {
          return routeError(error)
        }
      },
    },
  },
})
