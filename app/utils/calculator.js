export function evaluateCalculatorExpression(expression) {
  const source = String(expression || '')
  let index = 0

  function skipWhitespace() {
    while (index < source.length && /\s/.test(source[index])) index++
  }

  function parsePrimary() {
    skipWhitespace()
    if (source[index] === '(') {
      index++
      const value = parseExpression()
      skipWhitespace()
      if (source[index] !== ')') throw new Error('Kurung tidak seimbang.')
      index++
      return value
    }

    const remaining = source.slice(index)
    const number = remaining.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/)
    if (!number) throw new Error('Angka tidak valid.')
    index += number[0].length
    return Number(number[0])
  }

  function parseUnary() {
    skipWhitespace()
    if (source[index] === '+') {
      index++
      return parseUnary()
    }
    if (source[index] === '-') {
      index++
      return -parseUnary()
    }
    let value = parsePrimary()
    while (source[index] === '%') {
      value /= 100
      index++
    }
    return value
  }

  function parseTerm() {
    let value = parseUnary()
    while (true) {
      skipWhitespace()
      const operator = source[index]
      if (operator !== '*' && operator !== '/') break
      index++
      const right = parseUnary()
      if (operator === '/' && right === 0) throw new Error('Tidak dapat membagi dengan nol.')
      value = operator === '*' ? value * right : value / right
    }
    return value
  }

  function parseExpression() {
    let value = parseTerm()
    while (true) {
      skipWhitespace()
      const operator = source[index]
      if (operator !== '+' && operator !== '-') break
      index++
      const right = parseTerm()
      value = operator === '+' ? value + right : value - right
    }
    return value
  }

  if (!source.trim()) throw new Error('Masukkan ekspresi untuk dihitung.')
  const result = parseExpression()
  skipWhitespace()
  if (index !== source.length) throw new Error('Ekspresi tidak valid.')
  if (!Number.isFinite(result)) throw new Error('Hasil di luar rentang yang didukung.')
  return Object.is(result, -0) ? 0 : Number(result.toPrecision(12))
}

export function formatCalculatorValue(value) {
  if (!Number.isFinite(value)) return '0'
  return String(Object.is(value, -0) ? 0 : Number(value.toPrecision(12)))
}
