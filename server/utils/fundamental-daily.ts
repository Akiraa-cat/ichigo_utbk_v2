import { validateMateriLatex } from './materi-latex'

export const FUNDAMENTAL_GENERATOR_VERSION = 2
export const FUNDAMENTAL_QUESTION_COUNT = 50

export const FUNDAMENTAL_CATEGORIES = [
  { key: 'integer-operations', name: 'Operasi Bilangan' },
  { key: 'arithmetic', name: 'Aritmetika Dasar' },
  { key: 'algebra', name: 'Aljabar' },
  { key: 'properties', name: 'Komutatif & Asosiatif' },
  { key: 'exponents', name: 'Eksponensial' },
  { key: 'logarithms', name: 'Logaritma' },
  { key: 'mixed-fractions', name: 'Pecahan Campuran' },
  { key: 'decimals', name: 'Perkalian Desimal' },
  { key: 'percentages', name: 'Perkalian Persen' },
  { key: 'sequences', name: 'Barisan' },
] as const

export type FundamentalAnswerType = 'integer' | 'decimal' | 'fraction'

export interface FundamentalQuestion {
  id: string
  index: number
  categoryKey: typeof FUNDAMENTAL_CATEGORIES[number]['key']
  category: string
  prompt: string
  answer: string
  answerType: FundamentalAnswerType
  explanation: string
}

export interface FundamentalQuestionView extends Omit<FundamentalQuestion, 'answer' | 'answerType'> {}

export interface FundamentalAnswerDetail {
  questionId: string
  index: number
  categoryKey: FundamentalQuestion['categoryKey']
  category: string
  prompt: string
  userAnswer: string
  correctAnswer: string
  answerType: FundamentalAnswerType
  status: 'correct' | 'incorrect' | 'unanswered'
  explanation: string
}

function seededRandom(seed: string) {
  let state = 2166136261
  for (let i = 0; i < seed.length; i++) {
    state ^= seed.charCodeAt(i)
    state = Math.imul(state, 16777619)
  }
  return () => {
    state += 0x6D2B79F5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(random: () => number, values: readonly T[]): T {
  return values[Math.floor(random() * values.length)]!
}

function int(random: () => number, min: number, max: number) {
  return min + Math.floor(random() * (max - min + 1))
}

function decimal(value: number) {
  return value.toFixed(1).replace('.', ',')
}

function decimalProduct(value: number) {
  return value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',')
}

function inlineMath(expression: string) {
  return `\\(${expression}\\)`
}

function latexDecimal(value: string) {
  return value.replace(',', '{,}')
}

function formattedNumber(value: number): { answer: string; type: FundamentalAnswerType } {
  return Number.isInteger(value)
    ? { answer: String(value), type: 'integer' }
    : { answer: decimalProduct(value), type: 'decimal' }
}

function makeQuestion(
  date: string,
  index: number,
  categoryIndex: number,
  prompt: string,
  answer: string,
  answerType: FundamentalAnswerType,
  explanation: string,
): FundamentalQuestion {
  const category = FUNDAMENTAL_CATEGORIES[categoryIndex]!
  return {
    id: `${date}-v${FUNDAMENTAL_GENERATOR_VERSION}-${String(index + 1).padStart(2, '0')}`,
    index: index + 1,
    categoryKey: category.key,
    category: category.name,
    prompt,
    answer,
    answerType,
    explanation,
  }
}

export function generateFundamentalPackage(date: string, collisionAttempt = 0): FundamentalQuestion[] {
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null
  if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    throw new Error('Tanggal paket Fundamental Daily tidak valid.')
  }
  const random = seededRandom(`${date}:v${FUNDAMENTAL_GENERATOR_VERSION}:${collisionAttempt}`)
  const questions: FundamentalQuestion[] = []

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const a = int(random, 12, 72)
    const b = int(random, 4, 28)
    const operation = slot % 4
    if (operation === 0) questions.push(makeQuestion(date, index, 0, inlineMath(`${a}+${b}=?`), String(a + b), 'integer', `Konsep: penjumlahan bilangan bulat. Langkah: ${inlineMath(`${a}+${b}=${a + b}`)}.`))
    else if (operation === 1) questions.push(makeQuestion(date, index, 0, inlineMath(`${a + b}-${b}=?`), String(a), 'integer', `Konsep: pengurangan bilangan bulat. Langkah: ${inlineMath(`${a + b}-${b}=${a}`)}.`))
    else if (operation === 2) {
      const factor = int(random, 2, 9)
      questions.push(makeQuestion(date, index, 0, inlineMath(`${b}\\times${factor}=?`), String(b * factor), 'integer', `Konsep: perkalian bilangan bulat. Langkah: ${inlineMath(`${b}\\times${factor}=${b * factor}`)}.`))
    }
    else questions.push(makeQuestion(date, index, 0, inlineMath(`${a}-${b}=?`), String(a - b), 'integer', `Konsep: pengurangan bilangan bulat. Langkah: ${inlineMath(`${a}-${b}=${a - b}`)}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const divisor = int(random, 2, 12)
    const quotient = int(random, 3, 12)
    const a = int(random, 4, 15)
    const b = int(random, 3, 12)
    const pattern = slot % 5
    if (pattern === 0) questions.push(makeQuestion(date, index, 1, inlineMath(`${divisor * quotient}\\div${divisor}=?`), String(quotient), 'integer', `Konsep: pembagian sebagai operasi kebalikan perkalian. Langkah: ${inlineMath(`${divisor * quotient}\\div${divisor}=${quotient}`)}.`))
    else if (pattern === 1) questions.push(makeQuestion(date, index, 1, inlineMath(`${a}\\times${b}=?`), String(a * b), 'integer', `Konsep: perkalian bilangan bulat. Langkah: ${inlineMath(`${a}\\times${b}=${a * b}`)}.`))
    else if (pattern === 2) questions.push(makeQuestion(date, index, 1, inlineMath(`${a + b}-${a}=?`), String(b), 'integer', `Konsep: urutan operasi dasar. Langkah: ${inlineMath(`${a + b}-${a}=${b}`)}.`))
    else if (pattern === 3) questions.push(makeQuestion(date, index, 1, inlineMath(`${a}+${b}\\times2=?`), String(a + b * 2), 'integer', `Konsep: urutan operasi (perkalian sebelum penjumlahan). Langkah: ${inlineMath(`${a}+(${b}\\times2)=${a}+${b * 2}=${a + b * 2}`)}.`))
    else questions.push(makeQuestion(date, index, 1, inlineMath(`(${a}+${b})\\times2=?`), String((a + b) * 2), 'integer', `Konsep: urutan operasi dengan tanda kurung. Langkah: ${inlineMath(`(${a}+${b})\\times2=${a + b}\\times2=${(a + b) * 2}`)}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const x = int(random, 2, 18)
    const a = int(random, 2, 12)
    const divisor = int(random, 2, 8)
    const pattern = slot % 5
    if (pattern === 0) questions.push(makeQuestion(date, index, 2, `Jika ${inlineMath(`x+${a}=${x + a}`)}, berapakah ${inlineMath('x')}?`, String(x), 'integer', `Konsep: persamaan linear satu variabel. Kurangi kedua sisi dengan ${inlineMath(String(a))}: ${inlineMath(`x=${x + a}-${a}=${x}`)}.`))
    else if (pattern === 1) questions.push(makeQuestion(date, index, 2, `Jika ${inlineMath(`${a}x=${a * x}`)}, berapakah ${inlineMath('x')}?`, String(x), 'integer', `Konsep: koefisien mengalikan variabel. Bagi kedua sisi dengan ${inlineMath(String(a))}: ${inlineMath(`x=${a * x}\\div${a}=${x}`)}.`))
    else if (pattern === 2) questions.push(makeQuestion(date, index, 2, `Jika ${inlineMath(`x-${a}=${x - a}`)}, berapakah ${inlineMath('x')}?`, String(x), 'integer', `Konsep: operasi invers pada persamaan. Tambahkan ${inlineMath(String(a))} ke kedua sisi: ${inlineMath(`x=${x - a}+${a}=${x}`)}.`))
    else if (pattern === 3) questions.push(makeQuestion(date, index, 2, `Jika ${inlineMath(`x\\div${divisor}=${x}`)}, berapakah ${inlineMath('x')}?`, String(x * divisor), 'integer', `Konsep: operasi invers pada persamaan. Kalikan kedua sisi dengan ${inlineMath(String(divisor))}: ${inlineMath(`x=${x}\\times${divisor}=${x * divisor}`)}.`))
    else questions.push(makeQuestion(date, index, 2, `Jika ${inlineMath(`${x}+x=${x * 2}`)}, berapakah ${inlineMath('x')}?`, String(x), 'integer', `Konsep: suku sejenis. ${inlineMath(`${x}+x=2x=${x * 2}`)}, sehingga ${inlineMath(`x=${x}`)}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const a = int(random, 2, 12)
    const b = int(random, 3, 15)
    const pattern = slot % 5
    if (pattern === 0) questions.push(makeQuestion(date, index, 3, inlineMath(`${a}\\times${b}=${b}\\times?`), String(a), 'integer', `Konsep: sifat komutatif perkalian. Tukar urutan faktor: ${inlineMath(`${a}\\times${b}=${b}\\times${a}`)}.`))
    else if (pattern === 1) questions.push(makeQuestion(date, index, 3, inlineMath(`${a}+${b}=${b}+?`), String(a), 'integer', `Konsep: sifat komutatif penjumlahan. Tukar urutan suku: ${inlineMath(`${a}+${b}=${b}+${a}`)}.`))
    else if (pattern === 2) questions.push(makeQuestion(date, index, 3, inlineMath(`(${a}+${b})+4=${a}+(${b}+?)`), '4', 'integer', `Konsep: sifat asosiatif penjumlahan. Pengelompokan berubah, tetapi suku yang ditambahkan tetap sama: ${inlineMath(`(${a}+${b})+4=${a}+(${b}+4)`)}.`))
    else if (pattern === 3) questions.push(makeQuestion(date, index, 3, inlineMath(`(${a}\\times${b})\\times2=${a}\\times(${b}\\times?)`), '2', 'integer', `Konsep: sifat asosiatif perkalian. Faktor terakhir tetap ${inlineMath('2')}: ${inlineMath(`(${a}\\times${b})\\times2=${a}\\times(${b}\\times2)`)}.`))
    else questions.push(makeQuestion(date, index, 3, inlineMath(`?+${a}=${a}+${b}`), String(b), 'integer', `Konsep: sifat komutatif penjumlahan. Nilai yang hilang adalah ${inlineMath(String(b))}, sebab ${inlineMath(`${b}+${a}=${a}+${b}`)}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const base = [2, 2, 3, 3, 4][slot]!
    const exponent = slot % 2 === 0 ? 2 : 3
    questions.push(makeQuestion(date, index, 4, inlineMath(`${base}^{${exponent}}=?`), String(base ** exponent), 'integer', `Konsep: perpangkatan sebagai perkalian berulang. ${inlineMath(`${base}^{${exponent}}=${Array.from({ length: exponent }, () => String(base)).join('\\times')}=${base ** exponent}`)}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const base = pick(random, [2, 3, 5, 10] as const)
    const exponent = int(random, 2, 4)
    const value = base ** exponent
    questions.push(makeQuestion(date, index, 5, inlineMath(`\\log_{${base}}(${value})=?`), String(exponent), 'integer', `Konsep: logaritma adalah eksponen. Karena ${inlineMath(`${base}^{${exponent}}=${value}`)}, maka ${inlineMath(`\\log_{${base}}(${value})=${exponent}`)}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const whole = int(random, 1, 4)
    const denominator = int(random, 3, 8)
    const numerator = int(random, 1, denominator - 1)
    const improperNumerator = whole * denominator + numerator
    questions.push(makeQuestion(
      date,
      index,
      6,
      inlineMath(`${whole}\\frac{${numerator}}{${denominator}}=\\frac{?}{${denominator}}`),
      `${improperNumerator}/${denominator}`,
      'fraction',
      `Konsep: ubah pecahan campuran menjadi pecahan biasa. Kalikan bilangan bulat dengan penyebut, lalu tambahkan pembilang: ${inlineMath(`${whole}\\times${denominator}+${numerator}=${improperNumerator}`)}. Jadi ${inlineMath(`${whole}\\frac{${numerator}}{${denominator}}=\\frac{${improperNumerator}}{${denominator}}`)}.`,
    ))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const a = int(random, 12, 45)
    const b = int(random, 12, 45)
    const product = decimalProduct(a * b / 100)
    const leftDecimal = decimal(a / 10)
    const rightDecimal = decimal(b / 10)
    questions.push(makeQuestion(date, index, 7, inlineMath(`${latexDecimal(leftDecimal)}\\times${latexDecimal(rightDecimal)}=?`), product, 'decimal', `Konsep: perkalian desimal. ${inlineMath(`\\frac{${a}}{10}\\times\\frac{${b}}{10}=\\frac{${a * b}}{100}=${latexDecimal(product)}`)}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const percent = pick(random, [10, 20, 25, 50] as const)
    const amount = int(random, 2, 20) * 10
    const result = formattedNumber(percent * amount / 100)
    questions.push(makeQuestion(date, index, 8, inlineMath(`${percent}\\%\\times${amount}=?`), result.answer, result.type, `Konsep: ubah persen menjadi pecahan per seratus. ${inlineMath(`${percent}\\%\\times${amount}=\\frac{${percent}}{100}\\times${amount}=${latexDecimal(result.answer)}`)}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const start = int(random, 1, 8)
    if (slot % 2 === 0) {
      const step = int(random, 2, 9)
      const values = Array.from({ length: 4 }, (_, i) => start + i * step).join(',')
      questions.push(makeQuestion(date, index, 9, `${inlineMath(`${values},\\ldots`)} Suku berikutnya?`, String(start + 4 * step), 'integer', `Konsep: barisan aritmetika dengan beda ${inlineMath(String(step))}. Tambahkan beda ke suku terakhir: ${inlineMath(`${start + 3 * step}+${step}=${start + 4 * step}`)}.`))
    } else {
      const ratio = int(random, 2, 4)
      const values = Array.from({ length: 4 }, (_, i) => start * ratio ** i).join(',')
      questions.push(makeQuestion(date, index, 9, `${inlineMath(`${values},\\ldots`)} Suku berikutnya?`, String(start * ratio ** 4), 'integer', `Konsep: barisan geometri dengan rasio ${inlineMath(String(ratio))}. Kalikan suku terakhir dengan rasio: ${inlineMath(`${start * ratio ** 3}\\times${ratio}=${start * ratio ** 4}`)}.`))
    }
  }

  try {
    validateFundamentalPackage(questions)
  } catch (error) {
    if (collisionAttempt < 100 && error instanceof Error && error.message.includes('duplikat')) {
      return generateFundamentalPackage(date, collisionAttempt + 1)
    }
    throw error
  }
  return questions
}

export function validateFundamentalPackage(
  questions: FundamentalQuestion[],
  { requireLatex = true, validateLatex = true }: { requireLatex?: boolean; validateLatex?: boolean } = {},
) {
  if (questions.length !== FUNDAMENTAL_QUESTION_COUNT) throw new Error('Paket Fundamental Daily harus memiliki tepat 50 soal.')
  const counts = new Map<string, number>()
  const prompts = new Set<string>()
  questions.forEach((question, index) => {
    if (question.index !== index + 1 || !question.prompt.trim() || !question.explanation.trim()) {
      throw new Error(`Soal Fundamental Daily nomor ${index + 1} tidak valid.`)
    }
    if (requireLatex) {
      if (!question.prompt.includes('\\(') && !question.prompt.includes('\\[')) {
        throw new Error(`Soal Fundamental Daily nomor ${index + 1} belum menggunakan LaTeX.`)
      }
      if (validateLatex) {
        const latexErrors = [
          ...validateMateriLatex(question.prompt),
          ...validateMateriLatex(question.explanation),
        ]
        if (latexErrors.length) {
          throw new Error(`Konten matematika soal Fundamental Daily nomor ${index + 1} tidak valid.`)
        }
      }
    }
    counts.set(question.categoryKey, (counts.get(question.categoryKey) ?? 0) + 1)
    const prompt = question.prompt.replace(/\s+/g, ' ').trim().toLowerCase()
    if (prompts.has(prompt)) throw new Error(`Soal Fundamental Daily duplikat pada nomor ${index + 1}.`)
    prompts.add(prompt)
    if (!isFundamentalAnswerCorrect(question.answer, question.answer, question.answerType)) {
      throw new Error(`Format jawaban soal Fundamental Daily nomor ${index + 1} tidak valid.`)
    }
  })
  if (FUNDAMENTAL_CATEGORIES.some(category => counts.get(category.key) !== 5)) {
    throw new Error('Setiap kategori Fundamental Daily harus memiliki tepat lima soal.')
  }
}

interface Rational { numerator: bigint; denominator: bigint }

const BIGINT_ZERO = BigInt(0)
const BIGINT_TEN = BigInt(10)

function parseRational(value: string): Rational | null {
  const input = value.trim().replace(/\s+/g, '').replace(',', '.')
  if (/^[+-]?\d+\/[+-]?\d+$/.test(input)) {
    const [numeratorText, denominatorText] = input.split('/')
    if (!numeratorText || !denominatorText) return null
    const denominator = BigInt(denominatorText)
    if (denominator === BIGINT_ZERO) return null
    return { numerator: BigInt(numeratorText), denominator }
  }
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(input)) return null
  const negative = input.startsWith('-')
  const unsigned = input.replace(/^[+-]/, '')
  const [whole = '0', fraction = ''] = unsigned.split('.')
  const denominator = BIGINT_TEN ** BigInt(fraction.length)
  let numerator = BigInt((whole || '0') + fraction)
  if (negative) numerator *= BigInt(-1)
  return { numerator, denominator }
}

export function isFundamentalAnswerCorrect(
  answer: string,
  correctAnswer: string,
  answerType: FundamentalAnswerType,
): boolean {
  if (typeof answer !== 'string' || typeof correctAnswer !== 'string') return false
  const actual = answer.trim()
  if (!actual) return false
  if (answerType === 'fraction' && !/^[+-]?\d+\s*\/\s*[+-]?\d+$/.test(actual)) return false
  const actualValue = parseRational(actual)
  const expectedValue = parseRational(correctAnswer)
  if (!actualValue || !expectedValue) return false
  if (answerType === 'integer' && actualValue.numerator % actualValue.denominator !== BIGINT_ZERO) return false
  return actualValue.numerator * expectedValue.denominator === expectedValue.numerator * actualValue.denominator
}

export function scoreFundamentalAnswers(questions: FundamentalQuestion[], answers: Record<string, unknown>) {
  let correctCount = 0
  let incorrectCount = 0
  let unansweredCount = 0
  const details: FundamentalAnswerDetail[] = questions.map((question) => {
    const value = answers[question.id]
    const userAnswer = typeof value === 'string' ? value.trim() : ''
    const status = !userAnswer
      ? 'unanswered'
      : isFundamentalAnswerCorrect(userAnswer, question.answer, question.answerType)
        ? 'correct'
        : 'incorrect'
    if (status === 'correct') correctCount++
    else if (status === 'incorrect') incorrectCount++
    else unansweredCount++
    return {
      questionId: question.id,
      index: question.index,
      categoryKey: question.categoryKey,
      category: question.category,
      prompt: question.prompt,
      userAnswer,
      correctAnswer: question.answer,
      answerType: question.answerType,
      status,
      explanation: question.explanation,
    }
  })
  return {
    correctCount,
    incorrectCount,
    unansweredCount,
    accuracy: Math.round(correctCount / questions.length * 10000) / 100,
    details,
  }
}

export function toFundamentalQuestionView(questions: FundamentalQuestion[]): FundamentalQuestionView[] {
  return questions.map(({ answer: _answer, answerType: _answerType, ...question }) => question)
}

export function getJakartaDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}
