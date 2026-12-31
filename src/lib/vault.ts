import { keyOf, starter } from "./plan"
import type { Item } from "./plan"

export const storageKey = "dossier.plan.v1"
export const durationKey = "dossier.defaultMinutes"
const encoder = new TextEncoder()
const encode = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""))
const decode = (value: string) =>
  Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
type Vault = {
  key: CryptoKey
  salt: string
  raw: string | null
  items: Array<Item>
}
type VaultRecord = {
  salt: string
  iv: string
  data: string
}
async function derive(password: string, salt: string) {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  )
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: decode(salt), iterations: 600000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  )
}
async function decrypt(password: string, raw: string) {
  const parsed: unknown = JSON.parse(raw)
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error("Invalid local plan")
  const record = parsed as Record<string, unknown>
  if (
    typeof record.salt !== "string" ||
    typeof record.iv !== "string" ||
    typeof record.data !== "string"
  )
    throw new Error("Invalid local plan")
  const key = await derive(password, record.salt)
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decode(record.iv) },
    key,
    decode(record.data)
  )
  const items: unknown = JSON.parse(new TextDecoder().decode(plain))
  if (!Array.isArray(items)) throw new Error("Invalid local plan")
  return { key, salt: record.salt, items: items as Array<Item> }
}
export async function readPlan(password: string, raw: string) {
  const { items } = await decrypt(password, raw)
  return items
}
export async function openPlan(password: string, raw: string | null) {
  const record = raw ? (JSON.parse(raw) as Partial<VaultRecord>) : null
  const salt: string =
    record?.salt ?? encode(crypto.getRandomValues(new Uint8Array(16)))
  if (!raw) {
    const key = await derive(password, salt)
    return savePlan({ key, salt, raw, items: starter(keyOf(new Date())) })
  }
  const { key, items } = await decrypt(password, raw)
  return { key, salt, raw, items }
}
export async function savePlan(vault: Vault): Promise<Vault> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    vault.key,
    encoder.encode(JSON.stringify(vault.items))
  )
  const raw = JSON.stringify({
    salt: vault.salt,
    iv: encode(iv),
    data: encode(new Uint8Array(encrypted)),
  })
  await navigator.locks.request(storageKey, () => {
    if (localStorage.getItem(storageKey) !== vault.raw)
      throw new Error("Plan changed in another tab")
    localStorage.setItem(storageKey, raw)
  })
  return { ...vault, raw }
}
