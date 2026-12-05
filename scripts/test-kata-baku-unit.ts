import assert from 'node:assert/strict'
import {
  createKataBakuStudyRound,
  filterKataBakuPairsByMastery,
  groupKataBakuPairs,
  getKataBakuProgressSummary,
  isKataBakuAnswerCorrect,
} from '../app/utils/kataBaku.js'
import {
  getKataBakuCsvRowState,
  parseKataBakuCsv,
} from '../app/utils/kataBakuCsv.js'

const pairs = Array.from({ length: 25 }, (_, index) => ({
  pairId: `pair-${index + 1}`,
  standardWord: `Baku${index + 1}`,
  wordForms: [{ word: `Nonbaku${index + 1}`, classification: 'nonstandard' }],
  sortOrder: index + 1,
}))
const groups = groupKataBakuPairs(pairs)
assert.deepEqual(groups.map(group => group.pairs.length), [20, 5])
assert.ok(groups.every(group => group.pairs.length <= 20))
assert.deepEqual(
  groupKataBakuPairs(pairs.map(pair => ({ ...pair, groupNumber: pair.sortOrder <= 20 ? 1 : 2 })))
    .map(group => group.pairs.length),
  [20, 5],
  'persisted group assignments should remain stable and capped',
)

const mastered = { ...pairs[0], progress: { masteryStatus: 'mastered' } }
const unmastered = { ...pairs[1], progress: { masteryStatus: 'unlearned' } }
const masteryPairs = [mastered, unmastered]
assert.equal(getKataBakuProgressSummary(masteryPairs).mastered, 1)
assert.equal(getKataBakuProgressSummary(masteryPairs).unmastered, 1)
assert.deepEqual(filterKataBakuPairsByMastery(masteryPairs, 'mastered'), [mastered])
assert.deepEqual(filterKataBakuPairsByMastery(masteryPairs, 'unmastered'), [unmastered])
assert.equal(filterKataBakuPairsByMastery(masteryPairs, 'unmatched').length, 2)

const questionPairs = [
  {
    pairId: 'uncertain',
    standardWord: 'Besok',
    wordForms: [
      { word: 'Esok', classification: 'standard_variant' },
      { word: 'Besuk', classification: 'needs_review' },
    ],
  },
  {
    pairId: 'alpha',
    standardWord: 'Aktivitas',
    wordForms: [{ word: 'Aktifitas', classification: 'nonstandard' }],
  },
  {
    pairId: 'beta',
    standardWord: 'Analisis',
    wordForms: [{ word: 'Analisa', classification: 'nonstandard' }],
  },
]
const randomValues = [0.99, 0.1, 0.1, 0.9, 0.9]
const round = createKataBakuStudyRound(questionPairs, () => randomValues.shift() ?? 0)
assert.deepEqual(new Set(round.map(question => question.pairId)), new Set(['alpha', 'beta']))
assert.equal(round.length, 2, 'uncertain classifications must not become answer keys')
assert.ok(round.some(question => question.frontWord === 'Aktivitas' && question.isStandard))
assert.ok(round.some(question => question.frontWord === 'Analisa' && !question.isStandard))
assert.ok(round.every(question => question.frontWord !== question.reverseWord))
assert.equal(isKataBakuAnswerCorrect({ isStandard: true }, 'O'), true)
assert.equal(isKataBakuAnswerCorrect({ isStandard: true }, 'X'), false)
assert.equal(isKataBakuAnswerCorrect({ isStandard: false }, 'X'), true)
assert.equal(isKataBakuAnswerCorrect({ isStandard: false }, 'O'), false)

const existingPair = {
  pairId: 'existing',
  standardWord: 'Aktivitas',
  wordForms: [{ word: 'Aktifitas', classification: 'nonstandard' }],
}
const csv = parseKataBakuCsv([
  'kata_baku,kata_tidak_baku,arti,contoh,referensi_kbbi',
  'Analisis,Analisa,"Penyelidikan, penelitian","Contoh ""kutipan""",',
  'Analisis,Analisa,,,',
  'Apotek,Apotik,,,javascript:alert(1)',
].join('\r\n'), [existingPair])
assert.equal(csv.totalRows, 3)
assert.equal(csv.rows[0].definition, 'Penyelidikan, penelitian')
assert.equal(csv.rows[0].exampleUsage, 'Contoh "kutipan"')
assert.equal(csv.rows[0].include, true)
assert.equal(csv.rows[1].include, false, 'duplicate rows should be excluded from CSV preview')
assert.equal(getKataBakuCsvRowState(csv.rows[1], 1, csv.rows, [existingPair]).status, 'duplicate')
assert.equal(csv.rows[2].include, false, 'invalid references should be excluded')
assert.equal(getKataBakuCsvRowState(csv.rows[2], 2, csv.rows, [existingPair]).status, 'invalid')
assert.throws(() => parseKataBakuCsv('kata_baku,arti\nAbjad,huruf'))
assert.throws(() => parseKataBakuCsv('kata_baku,kata_tidak_baku\n"Aktivitas","Aktifitas'))

console.log('Kata Baku unit tests passed.')
