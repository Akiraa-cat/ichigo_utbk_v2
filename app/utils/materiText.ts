export interface MateriTextSegment {
  type: 'text' | 'break' | 'equation' | 'strong' | 'math-error'
  value?: string
  display?: boolean
}

const mathPattern = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$|(?:[A-Za-z](?:_[A-Za-z0-9]+)?\s*=\s*)?\\begin\{(?:aligned|array|bmatrix|Bmatrix|pmatrix|matrix|vmatrix|Vmatrix|cases)\}[\s\S]+?\\end\{(?:aligned|array|bmatrix|Bmatrix|pmatrix|matrix|vmatrix|cases)\}|-?\d+(?:\.\d+)?\\text\{[^}]+\})/g
const strongPattern = /\*\*([^*\n]+)\*\*/g
const rawMathPattern = /\\(?:frac|sqrt|sum|prod|int|lim|alpha|beta|gamma|theta|lambda|mu|pi|sigma|omega|cdot|times|neq|leq|geq|begin|end|text|left|right|infty|boxed|overline|underline|sin|cos|tan|log|ln)\b(?:\s*[_^]?\{[^}\n]*\}|\s*[_^]?[A-Za-z0-9]+){0,4}|\/(?:frac|sqrt|sum|prod|int|lim|alpha|beta|gamma|theta|lambda|mu|pi|sigma|omega)[A-Za-z0-9{}_^]*|\\\(|\\\)|\\\[|\\\]/g
const latexNCommands = new Set([
  'nabla', 'nearrow', 'neg', 'neq', 'nexists', 'ngeq', 'nleq', 'nmid',
  'natural', 'ni', 'not', 'nparallel', 'nprec', 'nrightarrow', 'nsim',
  'nsucc', 'nsubseteq', 'nsupseteq', 'nwarrow', 'nu',
])

export function isEquationTableColumn(headers: unknown, columnIndex: number): boolean {
  if (!Array.isArray(headers) || typeof headers[columnIndex] !== 'string') return false
  return /\b(rumus|formula|persamaan|equation|notasi)\b/i.test(headers[columnIndex])
}

export function normalizeMateriText(value: string): string {
  let normalized = value.replace(/\r\n?/g, '\n')
  let result = ''
  for (let index = 0; index < normalized.length; index++) {
    const char = normalized[index]!
    if (char === '\\' && normalized[index + 1] === 'n') {
      const next = normalized[index + 2]
      const command = normalized.slice(index + 1).match(/^n[a-zA-Z]*/)?.[0]
      const followingCommand = next === '\\'
        && (/^(?:begin|\\\[|\\\()/.test(normalized.slice(index + 3))
          || normalized[index + 3] === 'n')
      if (next === undefined || next === '\n' || !/[a-z]/.test(next) || !latexNCommands.has(command || '') || followingCommand) {
        result += '\n'
        index++
        continue
      }
    }
    result += char
  }
  normalized = result
  return normalized
}

function appendPlainText(result: MateriTextSegment[], value: string) {
  function appendSafeText(text: string) {
    let cursor = 0
    rawMathPattern.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = rawMathPattern.exec(text)) !== null) {
      if (match.index > cursor) result.push({ type: 'text', value: text.slice(cursor, match.index) })
      result.push({ type: 'math-error', value: 'Rumus perlu direvisi.' })
      cursor = match.index + match[0].length
    }
    if (cursor < text.length) result.push({ type: 'text', value: text.slice(cursor) })
  }

  const lines = value.split('\n')
  lines.forEach((line, lineIndex) => {
    if (lineIndex) result.push({ type: 'break' })
    let cursor = 0
    let match: RegExpExecArray | null
    strongPattern.lastIndex = 0
    while ((match = strongPattern.exec(line)) !== null) {
      if (match.index > cursor) appendSafeText(line.slice(cursor, match.index))
      if (rawMathPattern.test(match[1] || '')) result.push({ type: 'math-error', value: 'Rumus perlu direvisi.' })
      else result.push({ type: 'strong', value: match[1] })
      rawMathPattern.lastIndex = 0
      cursor = match.index + match[0].length
    }
    if (cursor < line.length) appendSafeText(line.slice(cursor).replace(/\*\*/g, ''))
  })
}

export function tokenizeMateriText(value: string): MateriTextSegment[] {
  const source = normalizeMateriText(String(value ?? ''))
  const result: MateriTextSegment[] = []
  let cursor = 0
  let match: RegExpExecArray | null
  mathPattern.lastIndex = 0

  while ((match = mathPattern.exec(source)) !== null) {
    appendPlainText(result, source.slice(cursor, match.index))
    const token = match[0]
    const display = token.startsWith('$$') || token.startsWith('\\[') || token.startsWith('\\begin{')
    const expression = token.startsWith('$$')
      ? token.slice(2, -2)
      : token.startsWith('\\[')
        ? token.slice(2, -2)
        : token.startsWith('\\(')
          ? token.slice(2, -2)
          : token.startsWith('$')
            ? token.slice(1, -1)
            : token
    result.push({ type: 'equation', value: expression, display })
    cursor = match.index + token.length
  }
  appendPlainText(result, source.slice(cursor))
  return result
}
