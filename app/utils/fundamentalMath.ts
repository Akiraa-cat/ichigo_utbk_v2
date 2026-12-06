type FundamentalAnswerType = 'integer' | 'decimal' | 'fraction'

export function formatFundamentalAnswer(value: string, type?: FundamentalAnswerType) {
  const answer = value.trim()
  if (!answer || !type) return answer

  if (type === 'fraction') {
    const parts = answer.split('/').map(part => part.trim())
    if (parts.length !== 2 || !/^[+-]?\d+$/.test(parts[0]!) || !/^[+-]?\d+$/.test(parts[1]!)) return answer
    return `\\(\\frac{${parts[0]}}{${parts[1]}}\\)`
  }

  if (type === 'decimal') {
    if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(answer)) return answer
    return `\\(${answer.replace(',', '{,}')}\\)`
  }

  return /^[+-]?\d+$/.test(answer) ? `\\(${answer}\\)` : answer
}
