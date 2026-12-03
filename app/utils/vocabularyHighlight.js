export function splitVocabularyText(text, targetPhrase) {
  const source = String(text || '')
  const term = String(targetPhrase || '').trim()
  if (!source || !term) return [{ text: source, highlight: false }]

  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`(^|[^\\p{L}\\p{N}])(${escaped})(?=$|[^\\p{L}\\p{N}])`, 'giu')
  const parts = []
  let lastIndex = 0
  let match

  while ((match = regex.exec(source)) !== null) {
    const start = match.index + match[1].length
    if (start > lastIndex) parts.push({ text: source.slice(lastIndex, start), highlight: false })
    parts.push({ text: source.slice(start, start + match[2].length), highlight: true })
    lastIndex = start + match[2].length
    if (match[0].length === 0) regex.lastIndex++
  }
  if (lastIndex < source.length) parts.push({ text: source.slice(lastIndex), highlight: false })
  return parts
}

export function getExampleTranslationTarget(exampleTranslation, explicitTarget, translationId) {
  const source = String(exampleTranslation || '')
  const directTarget = String(explicitTarget || '').trim()
  if (directTarget && containsPhrase(source, directTarget)) return directTarget

  const matches = [...new Set(
    String(translationId || '')
      .split(/[;,\n]/)
      .map(value => value.trim().replace(/[.!?]+$/, '').trim())
      .filter(value => value && containsPhrase(source, value)),
  )]
  return matches.length === 1 ? matches[0] : ''
}

function containsPhrase(text, phrase) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(text)
}
