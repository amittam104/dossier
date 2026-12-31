export type Topic = {
  title: string
  date: string
  minutes: number
  notes: string
  done: boolean
}
export type HistoryEntry = Topic & {
  at: string | null
  action?: string
  actor?: string
  completedAt?: string | null
  unknownFields?: string[]
}
export type Item = Topic & {
  id: string
  revision?: number
  history: Array<HistoryEntry>
}
export const keyOf = (date: Date) =>
  [
    date.getFullYear().toString().padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
export function isValidDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, monthNumber, day] = value.split("-").map(Number)
  if (year < 1900 || year > 9999) return false
  const date = new Date(Date.UTC(year, monthNumber - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === monthNumber - 1 &&
    date.getUTCDate() === day
  )
}
export function isValidTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value }).format(new Date())
    return true
  } catch {
    return false
  }
}
export function todayInTimeZone(timeZone: string) {
  if (!isValidTimeZone(timeZone)) return keyOf(new Date())
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date())
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? ""
  return `${part("year")}-${part("month")}-${part("day")}`
}
export const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  )
export const parse = (day: string) => new Date(day + "T12:00:00")
export function shift(day: string, n: number) {
  const d = parse(day)
  d.setDate(d.getDate() + n)
  return keyOf(d)
}
export function monday(day: string) {
  return shift(day, -((parse(day).getDay() + 6) % 7))
}
export function month(day: string, n = 0) {
  const d = parse(day)
  d.setMonth(d.getMonth() + n, 1)
  return keyOf(d)
}
export function format(
  day: string,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }
) {
  return parse(day).toLocaleDateString("en-GB", options)
}
export function revise(topic: Topic, prior?: Item): Item {
  const { title, date, minutes, notes, done } = topic
  const snapshot = { title, date, minutes, notes, done }
  return {
    ...snapshot,
    id: prior?.id ?? crypto.randomUUID(),
    history: [
      ...(prior?.history ?? []),
      { ...snapshot, at: new Date().toISOString() },
    ],
  }
}
export function starter(today: string) {
  const lessons: Array<[number, number, string, string]> = [
    [
      0,
      20,
      "Define the intended purpose",
      "Read EU MDR Article 2(12). Draft a one-sentence intended purpose for a balloon catheter, including the patient group and clinical setting.",
    ],
    [
      0,
      15,
      "Check the device label",
      "Compare your draft with the information required by Annex I, section 23.2. Flag one possible mismatch.",
    ],
    [
      0,
      10,
      "Map a labelling risk",
      "Use ISO 14971 to connect a missing warning to a hazardous situation and possible harm.",
    ],
    [
      1,
      30,
      "Classify a catheter",
      "Read Annex VIII, Rule 6. List the assumptions you need before choosing a class.",
    ],
    [
      1,
      15,
      "Challenge the classification",
      "How would contact with the central circulatory system affect your rationale?",
    ],
    [
      2,
      40,
      "Trace a stent requirement",
      "Connect one Annex I requirement to design evidence and a label claim.",
    ],
    [
      3,
      30,
      "Review document controls",
      "Use ISO 13485 clause 4.2.4 to sketch the approval path for a revised label.",
    ],
    [
      4,
      35,
      "Build a risk control chain",
      "Trace a catheter failure from hazard to verification of a risk control using ISO 14971.",
    ],
    [
      5,
      30,
      "Compare two IFU revisions",
      "List evidence you would request before approving a warning change.",
    ],
    [
      7,
      45,
      "Index the technical file",
      "Use Annex II to outline the supporting documents for a stent.",
    ],
    [
      10,
      40,
      "Review clinical evidence",
      "Read Article 61. Identify the clinical claims that need supporting evidence.",
    ],
    [
      14,
      35,
      "Plan post-market surveillance",
      "Outline two data sources for an Annex III surveillance plan.",
    ],
    [
      21,
      45,
      "Draft a conformity checklist",
      "Read Article 52 and note where notified body involvement may be needed.",
    ],
  ]
  return lessons.map(([offset, minutes, title, notes]) =>
    revise({ date: shift(today, offset), minutes, title, notes, done: false })
  )
}
