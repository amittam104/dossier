import { keyOf, starter } from "./plan"
import type { Item } from "./plan"

export const storageKey = "dossier.plan.v1"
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
export async function openPlan(password: string, raw: string | null) {
  const record = raw ? JSON.parse(raw) : null
  const salt: string =
    record?.salt ?? encode(crypto.getRandomValues(new Uint8Array(16)))
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  )
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: decode(salt), iterations: 600000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  )
  if (!record)
    return savePlan({ key, salt, raw, items: starter(keyOf(new Date())) })
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decode(record.iv) },
    key,
    decode(record.data)
  )
  const items: Array<Item> = JSON.parse(new TextDecoder().decode(plain))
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
