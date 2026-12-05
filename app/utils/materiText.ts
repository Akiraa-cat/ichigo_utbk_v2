export interface MateriTextSegment {
  type: 'text' | 'break' | 'equation' | 'strong'
  value?: string
  display?: boolean
}

const mathPattern = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$|(?:[A-Za-z](?:_[A-Za-z0-9]+)?\s*=\s*)?\\begin\{(?:aligned|array|bmatrix|Bmatrix|pmatrix|matrix|vmatrix|Vmatrix|cases)\}[\s\S]+?\\end\{(?:aligned|array|bmatrix|Bmatrix|pmatrix|matrix|vmatrix|cases)\}|-?\d+(?:\.\d+)?\\text\{[^}]+\})/g
const strongPattern = /\*\*([^*\n]+)\*\*/g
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
  const lines = value.split('\n')
  lines.forEach((line, lineIndex) => {
    if (lineIndex) result.push({ type: 'break' })
    const firstSegment = result.length
    let cursor = 0
    let match: RegExpExecArray | null
    strongPattern.lastIndex = 0
    while ((match = strongPattern.exec(line)) !== null) {
      if (match.index > cursor) result.push({ type: 'text', value: line.slice(cursor, match.index) })
      result.push({ type: 'strong', value: match[1] })
      cursor = match.index + match[0].length
    }
    if (cursor < line.length) result.push({ type: 'text', value: line.slice(cursor) })
    for (let index = firstSegment; index < result.length; index++) {
      const segment = result[index]
      if (segment?.type === 'text' && segment.value?.includes('**')) {
        segment.value = segment.value.replace(/\*\*/g, '')
      }
    }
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
