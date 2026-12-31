import { createFileRoute } from "@tanstack/react-router"
import { assertSameOrigin, json, readJson } from "@/server/errors"
import { createItem, listPlan } from "@/server/plan"
import { routeError, routeSession } from "@/server/route"

export const Route = createFileRoute("/api/plan")({
  server: {
    handlers: {
      GET: async ({ context, request }) => {
        try {
          const session = await routeSession(context, request)
          const items = await listPlan(session.db, session.user.id)
          return json({ items })
        } catch (error) {
          return routeError(error)
        }
      },
      POST: async ({ context, request }) => {
        try {
          assertSameOrigin(request)
          const session = await routeSession(context, request)
          const body = await readJson(request)
          const item = await createItem(
            session.db,
            session.d1,
            session.user.id,
            body
          )
          return json({ item }, 201)
        } catch (error) {
          return routeError(error)
        }
      },
    },
  },
})
