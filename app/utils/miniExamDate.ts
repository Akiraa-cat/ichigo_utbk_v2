function jakartaDateParts(value: string) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00+07:00`)
    : new Date(value)
  const parts = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).formatToParts(date)
  return Object.fromEntries(parts.map(part => [part.type, part.value]))
}

export function formatMiniExamPeriod(periodStart: string, deadlineAt: string) {
  const start = jakartaDateParts(periodStart)
  const end = jakartaDateParts(deadlineAt)
  if (start.year === end.year && start.month === end.month) {
    return `${start.day}–${end.day} ${end.month} ${end.year}`
  }
  const startLabel = start.year === end.year
    ? `${start.day} ${start.month}`
    : `${start.day} ${start.month} ${start.year}`
  return `${startLabel}–${end.day} ${end.month} ${end.year}`
}
