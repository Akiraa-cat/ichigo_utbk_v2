import assert from 'node:assert/strict'
import {
  FUNDAMENTAL_CATEGORIES,
  FUNDAMENTAL_QUESTION_COUNT,
  generateFundamentalPackage,
  getJakartaDate,
  isFundamentalAnswerCorrect,
  scoreFundamentalAnswers,
  validateFundamentalPackage,
} from '../server/utils/fundamental-daily'
import { formatFundamentalAnswer } from '../app/utils/fundamentalMath'

const first = generateFundamentalPackage('2026-12-06')
assert.equal(first.length, FUNDAMENTAL_QUESTION_COUNT)
assert.deepEqual(generateFundamentalPackage('2026-12-06'), first, 'same date must have a stable question package')
assert.notDeepEqual(generateFundamentalPackage('2026-12-07'), first, 'different dates must produce variation')
assert.equal(getJakartaDate(new Date('2026-12-05T17:00:00.000Z')), '2026-12-06', 'daily date follows Asia/Jakarta')
assert.equal(new Set(first.map(question => question.prompt)).size, 50, 'package prompts must be unique')
assert.deepEqual(
  FUNDAMENTAL_CATEGORIES.map(category => first.filter(question => question.categoryKey === category.key).length),
  Array(10).fill(5),
)
validateFundamentalPackage(first)
const mixedFraction = first.find(question => question.categoryKey === 'mixed-fractions')
assert.ok(mixedFraction?.prompt.includes('\\(') && mixedFraction.prompt.includes('\\frac{'))
assert.ok(!mixedFraction?.prompt.match(/\d+\s+\d+\/\d+/), 'mixed fractions must not be stored as plain text')
assert.equal(formatFundamentalAnswer('7/3', 'fraction'), '\\(\\frac{7}{3}\\)')
assert.equal(formatFundamentalAnswer('2,5', 'decimal'), '\\(2{,}5\\)')

for (let offset = 0; offset < 100; offset++) {
  const date = new Date(Date.UTC(2026, 0, 1 + offset)).toISOString().slice(0, 10)
  const questions = generateFundamentalPackage(date)
  assert.equal(questions.length, 50)
  assert.equal(new Set(questions.map(question => question.prompt)).size, 50)
  for (const question of questions) {
    assert.ok(isFundamentalAnswerCorrect(question.answer, question.answer, question.answerType))
    assert.ok(question.explanation.length > 0)
  }
}

assert.ok(isFundamentalAnswerCorrect('2,5', '2.5', 'decimal'))
assert.ok(isFundamentalAnswerCorrect('1/2', '0.5', 'decimal'))
assert.ok(isFundamentalAnswerCorrect('14 / 6', '7/3', 'fraction'))
assert.ok(!isFundamentalAnswerCorrect('0,5', '1/2', 'fraction'), 'fraction questions require a fraction answer format')
assert.ok(!isFundamentalAnswerCorrect('2.1', '2.5', 'decimal'))
assert.ok(!isFundamentalAnswerCorrect('1/0', '1', 'decimal'))
assert.ok(isFundamentalAnswerCorrect('-1,25', '-5/4', 'decimal'))
assert.ok(!isFundamentalAnswerCorrect('1.5', '2', 'integer'))

const partial = scoreFundamentalAnswers(first.slice(0, 3), {
  [first[0]!.id]: first[0]!.answer,
  [first[1]!.id]: 'incorrect',
})
assert.equal(partial.correctCount, 1)
assert.equal(partial.incorrectCount, 1)
assert.equal(partial.unansweredCount, 1)
assert.equal(partial.accuracy, 33.33)
console.log('Fundamental Daily generator, deterministic dates, categories, answer validation, and scoring passed.')
