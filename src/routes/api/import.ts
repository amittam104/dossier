import { createFileRoute } from "@tanstack/react-router"
import { assertSameOrigin, json, readJson } from "@/server/errors"
import { importItems } from "@/server/plan"
import { routeError, routeSession } from "@/server/route"

export const Route = createFileRoute("/api/import")({
  server: {
    handlers: {
      POST: async ({ context, request }) => {
        try {
          assertSameOrigin(request)
          const session = await routeSession(context, request)
          const body = await readJson(request)
          const result = await importItems(
            session.db,
            session.d1,
            session.user.id,
            body
          )
          return json(result)
        } catch (error) {
          return routeError(error)
        }
      },
    },
  },
})
