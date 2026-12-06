import katex from 'katex'

const delimiterPattern = /\\\(|\\\)|\\\[|\\\]|\$\$?|\n/g
const rawLatexCommandPattern = /(?:\\|\/)(?:frac|sqrt|sum|prod|int|lim|alpha|beta|gamma|theta|lambda|mu|pi|sigma|omega|cdot|times|neq|leq|geq|begin|end|text|left|right|infty|boxed|overline|underline|sin|cos|tan|log|ln)(?:\b|(?=[0-9{_^]))/

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function validateMathDelimiters(value: string, path: string, errors: string[]) {
  const tokens: Array<{ value: string; index: number }> = []
  delimiterPattern.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = delimiterPattern.exec(value)) !== null) {
    if (match[0] !== '\n') tokens.push({ value: match[0], index: match.index })
  }

  let cursor = 0
  const pairedSpans: Array<[number, number]> = []
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!.value
    const closing = token === '\\)' || token === '\\]'
    if (closing) {
      errors.push(`${path}: delimiter matematika penutup tidak berpasangan.`)
      continue
    }

    const expected = token === '\\(' ? '\\)' : token === '\\[' ? '\\]' : token === '$$' ? '$$' : '$'
    let closeIndex = index + 1
    while (closeIndex < tokens.length && tokens[closeIndex]!.value !== expected) {
      if (['\\(', '\\[', '$', '$$'].includes(tokens[closeIndex]!.value)) break
      closeIndex++
    }
    if (closeIndex >= tokens.length || tokens[closeIndex]!.value !== expected) {
      if (token === '\\(' || token === '\\[') {
        errors.push(`${path}: delimiter matematika pembuka tidak berpasangan.`)
      }
      continue
    }

    const start = tokens[index]!.index + token.length
    const end = tokens[closeIndex]!.index
    pairedSpans.push([tokens[index]!.index, tokens[closeIndex]!.index + expected.length])
    const expression = value.slice(start, end).trim()
    try {
      katex.renderToString(expression, { throwOnError: true, trust: false, strict: 'error' })
    } catch {
      errors.push(`${path}: ekspresi matematika tidak dapat dirender.`)
    }
    index = closeIndex
    cursor = closeIndex + 1
  }

  if (tokens.slice(cursor).some(item => ['\\)', '\\]'].includes(item.value))) {
    errors.push(`${path}: delimiter matematika tidak berpasangan.`)
  }

  let plainText = value
  for (const [start, end] of pairedSpans.reverse()) {
    plainText = `${plainText.slice(0, start)} ${plainText.slice(end)}`
  }
  if (rawLatexCommandPattern.test(plainText)) {
    errors.push(`${path}: notasi LaTeX harus berada di dalam delimiter matematika.`)
  }
}

function visit(value: unknown, path: string, errors: string[]) {
  if (typeof value === 'string') {
    if (path.endsWith('.svg')) return
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value)) {
      errors.push(`${path}: ditemukan karakter kontrol yang tidak valid.`)
      return
    }
    if (path.endsWith('.formula')) {
      try {
        katex.renderToString(value.trim(), { throwOnError: true, trust: false, strict: 'error' })
      } catch {
        errors.push(`${path}: rumus tidak valid atau tidak dapat dirender.`)
      }
      return
    }
    validateMathDelimiters(value, path, errors)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => visit(item, `${path}[${index}]`, errors))
    return
  }
  if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) visit(item, path ? `${path}.${key}` : key, errors)
  }
}

export function validateMateriLatex(value: unknown): string[] {
  const errors: string[] = []
  visit(value, 'materi', errors)
  return errors
}
