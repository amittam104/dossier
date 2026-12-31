import process from "node:process"

const identityEnvNames = [
  "ACCESS_TEAM_DOMAIN",
  "ACCESS_AUD_PRODUCTION",
  "ACCESS_AUD_PREVIEW",
  "ACCESS_ALLOWED_EMAIL",
] as const

if (
  process.env.GITHUB_ACTIONS === "true" &&
  process.env.GITHUB_EVENT_NAME === "push"
) {
  const missing = identityEnvNames.filter((name) => !process.env[name]?.trim())
  if (missing.length > 0)
    throw new Error(
      `Missing required deployment environment variables: ${missing.join(", ")}`
    )
}

const envText = (name: string) => ({
  type: "text" as const,
  value: process.env[name] ?? "",
})

type ConfigContext = { mode?: string; isPreview?: boolean }

export default ({ mode, isPreview }: ConfigContext = {}) => {
  const production = mode === "production" && !isPreview
  return {
    worker: {
      name: "dossier",
      entrypoint: "@tanstack/react-start/server-entry",
      compatibilityDate: "2026-12-17",
      compatibilityFlags: ["nodejs_compat"],
      workersDev: true,
      env: {
        DB: {
          type: "d1" as const,
          id: production
            ? "77835d90-05f3-46d9-8c99-65f402fac705"
            : "5884e9e7-6728-4b83-bbe4-0a6e75c88eec",
          name: production ? "dossier-production" : "dossier-preview",
        },
        ACCESS_TEAM_DOMAIN: envText("ACCESS_TEAM_DOMAIN"),
        ACCESS_AUD: envText(
          production ? "ACCESS_AUD_PRODUCTION" : "ACCESS_AUD_PREVIEW"
        ),
        ACCESS_ALLOWED_EMAIL: envText("ACCESS_ALLOWED_EMAIL"),
      },
    },
  }
}
