export const FUNDAMENTAL_GENERATOR_VERSION = 1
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
    if (operation === 0) questions.push(makeQuestion(date, index, 0, `${a} + ${b} = ?`, String(a + b), 'integer', `${a} ditambah ${b} sama dengan ${a + b}.`))
    else if (operation === 1) questions.push(makeQuestion(date, index, 0, `${a + b} − ${b} = ?`, String(a), 'integer', `${a + b} dikurangi ${b} sama dengan ${a}.`))
    else if (operation === 2) {
      const factor = int(random, 2, 9)
      questions.push(makeQuestion(date, index, 0, `${b} × ${factor} = ?`, String(b * factor), 'integer', `Kalikan kedua bilangan bulat tersebut: ${b * factor}.`))
    }
    else questions.push(makeQuestion(date, index, 0, `${a} − ${b} = ?`, String(a - b), 'integer', `${a} dikurangi ${b} sama dengan ${a - b}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const divisor = int(random, 2, 12)
    const quotient = int(random, 3, 12)
    const a = int(random, 4, 15)
    const b = int(random, 3, 12)
    const pattern = slot % 5
    if (pattern === 0) questions.push(makeQuestion(date, index, 1, `${divisor * quotient} ÷ ${divisor} = ?`, String(quotient), 'integer', `${divisor * quotient} dibagi ${divisor} sama dengan ${quotient}.`))
    else if (pattern === 1) questions.push(makeQuestion(date, index, 1, `${a} × ${b} = ?`, String(a * b), 'integer', `${a} dikali ${b} sama dengan ${a * b}.`))
    else if (pattern === 2) questions.push(makeQuestion(date, index, 1, `${a + b} − ${a} = ?`, String(b), 'integer', `${a + b} dikurangi ${a} sama dengan ${b}.`))
    else if (pattern === 3) questions.push(makeQuestion(date, index, 1, `${a} + ${b} × 2 = ?`, String(a + b * 2), 'integer', 'Kerjakan perkalian sebelum penjumlahan.'))
    else questions.push(makeQuestion(date, index, 1, `(${a} + ${b}) × 2 = ?`, String((a + b) * 2), 'integer', 'Jumlahkan isi kurung, lalu kalikan 2.'))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const x = int(random, 2, 18)
    const a = int(random, 2, 12)
    const divisor = int(random, 2, 8)
    const pattern = slot % 5
    if (pattern === 0) questions.push(makeQuestion(date, index, 2, `Jika x + ${a} = ${x + a}, berapakah x?`, String(x), 'integer', `Kurangi kedua sisi dengan ${a}; x = ${x}.`))
    else if (pattern === 1) questions.push(makeQuestion(date, index, 2, `Jika ${a}x = ${a * x}, berapakah x?`, String(x), 'integer', `Bagi kedua sisi dengan ${a}; x = ${x}.`))
    else if (pattern === 2) questions.push(makeQuestion(date, index, 2, `Jika x − ${a} = ${x - a}, berapakah x?`, String(x), 'integer', `Tambahkan ${a} ke kedua sisi; x = ${x}.`))
    else if (pattern === 3) questions.push(makeQuestion(date, index, 2, `Jika x ÷ ${divisor} = ${x}, berapakah x?`, String(x * divisor), 'integer', `Kalikan kedua sisi dengan ${divisor}; x = ${x * divisor}.`))
    else questions.push(makeQuestion(date, index, 2, `Jika ${x} + x = ${x * 2}, berapakah x?`, String(x), 'integer', `Dua kali x sama dengan ${x * 2}, jadi x = ${x}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const a = int(random, 2, 12)
    const b = int(random, 3, 15)
    const pattern = slot % 5
    if (pattern === 0) questions.push(makeQuestion(date, index, 3, `${a} × ${b} = ${b} × ?`, String(a), 'integer', 'Sifat komutatif: urutan faktor dapat ditukar.'))
    else if (pattern === 1) questions.push(makeQuestion(date, index, 3, `${a} + ${b} = ${b} + ?`, String(a), 'integer', 'Sifat komutatif: urutan suku dapat ditukar.'))
    else if (pattern === 2) questions.push(makeQuestion(date, index, 3, `(${a} + ${b}) + 4 = ${a} + (${b} + ?)`, '4', 'integer', 'Sifat asosiatif: pengelompokan suku dapat diubah.'))
    else if (pattern === 3) questions.push(makeQuestion(date, index, 3, `(${a} × ${b}) × 2 = ${a} × (${b} × ?)`, '2', 'integer', 'Sifat asosiatif: pengelompokan faktor dapat diubah.'))
    else questions.push(makeQuestion(date, index, 3, `? + ${a} = ${a} + ${b}`, String(b), 'integer', 'Sifat komutatif penjumlahan: suku yang hilang adalah nilai di sisi lainnya.'))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const base = [2, 2, 3, 3, 4][slot]!
    const exponent = slot % 2 === 0 ? 2 : 3
    questions.push(makeQuestion(date, index, 4, `${base}${exponent === 2 ? '²' : '³'} = ?`, String(base ** exponent), 'integer', `${base} dipangkatkan ${exponent} sama dengan ${base ** exponent}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const base = pick(random, [2, 3, 5, 10] as const)
    const exponent = int(random, 2, 4)
    const value = base ** exponent
    questions.push(makeQuestion(date, index, 5, `log${base} ${value} = ?`, String(exponent), 'integer', `Karena ${base} pangkat ${exponent} sama dengan ${value}, hasil logaritmanya ${exponent}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const whole = int(random, 1, 4)
    const denominator = int(random, 3, 8)
    const numerator = int(random, 1, denominator - 1)
    questions.push(makeQuestion(date, index, 6, `${whole} ${numerator}/${denominator} = …/${denominator}`, String(whole * denominator + numerator) + `/${denominator}`, 'fraction', `Pecahan biasa: ${whole} × ${denominator} + ${numerator} = ${whole * denominator + numerator}, jadi ${whole * denominator + numerator}/${denominator}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const a = int(random, 12, 45)
    const b = int(random, 12, 45)
    const product = decimalProduct(a * b / 100)
    questions.push(makeQuestion(date, index, 7, `${decimal(a / 10)} × ${decimal(b / 10)} = ?`, product, 'decimal', `Kalikan tanpa koma, lalu letakkan dua angka desimal pada hasil: ${product}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const percent = pick(random, [10, 20, 25, 50] as const)
    const amount = int(random, 2, 20) * 10
    const result = formattedNumber(percent * amount / 100)
    questions.push(makeQuestion(date, index, 8, `${percent}% × ${amount} = ?`, result.answer, result.type, `${percent}% sama dengan ${percent / 100}; hasilnya ${result.answer}.`))
  }

  for (let slot = 0; slot < 5; slot++) {
    const index = questions.length
    const start = int(random, 1, 8)
    if (slot % 2 === 0) {
      const step = int(random, 2, 9)
      const values = Array.from({ length: 4 }, (_, i) => start + i * step).join(', ')
      questions.push(makeQuestion(date, index, 9, `${values}, … Suku berikutnya?`, String(start + 4 * step), 'integer', `Pola bertambah ${step}; suku berikutnya adalah ${start + 4 * step}.`))
    } else {
      const ratio = int(random, 2, 4)
      const values = Array.from({ length: 4 }, (_, i) => start * ratio ** i).join(', ')
      questions.push(makeQuestion(date, index, 9, `${values}, … Suku berikutnya?`, String(start * ratio ** 4), 'integer', `Pola dikali ${ratio}; suku berikutnya adalah ${start * ratio ** 4}.`))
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

export function validateFundamentalPackage(questions: FundamentalQuestion[]) {
  if (questions.length !== FUNDAMENTAL_QUESTION_COUNT) throw new Error('Paket Fundamental Daily harus memiliki tepat 50 soal.')
  const counts = new Map<string, number>()
  const prompts = new Set<string>()
  questions.forEach((question, index) => {
    if (question.index !== index + 1 || !question.prompt.trim() || !question.explanation.trim()) {
      throw new Error(`Soal Fundamental Daily nomor ${index + 1} tidak valid.`)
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
