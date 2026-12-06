import {
  buildMiniExamSchedules,
  getMiniExamSchedulesForDisplay,
  getUpcomingMiniExamSchedules,
  getInitialMiniExamAnchor,
  getJakartaDate,
  getMiniExamStatus,
  isMiniExamPreGenerationWindow,
  gradeMiniExam,
  MINI_EXAM_DOMAINS,
  MINI_EXAM_LEVELS,
  validateMiniExamSource,
  type MiniExamDifficulty,
  type MiniExamOptionId,
} from '../server/utils/mini-exam'
import {
  generateMiniExamQuestions,
  validateMiniExamQuestionPayload,
  type MiniExamGenerationTarget,
} from '../server/services/mini-exam-generation'
import { formatMiniExamPeriod } from '../app/utils/miniExamDate'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function expectThrow(callback: () => unknown, message: string) {
  let didThrow = false
  try {
    callback()
  } catch {
    didThrow = true
  }
  assert(didThrow, message)
}

const materials = validateMiniExamSource()
assert(materials.length === 213, 'The audited Mini Exam source should contain all 213 materials.')
for (const domain of MINI_EXAM_DOMAINS) {
  for (const level of MINI_EXAM_LEVELS) {
    assert(materials.some(material => material.domain === domain.label && material.tier === level), `${domain.label} is missing ${level}.`)
  }
}

const sunday = new Date('2026-12-06T15:00:00.000Z')
assert(getJakartaDate(sunday) === '2026-12-06', 'Jakarta date calculation should not use the process timezone.')
assert(getInitialMiniExamAnchor(sunday) === '2026-12-07', 'A Sunday first run should anchor the next Monday.')
assert(
  formatMiniExamPeriod('2026-12-07', '2026-12-09T16:59:59.999Z') === '7–9 Des 2026',
  'Fundamental should display its activation week as December 7–9.',
)
assert(
  formatMiniExamPeriod('2026-12-07', '2026-12-13T17:00:00.000Z') === '7–14 Des 2026',
  'Intermediate should display its activation week as December 7–14.',
)
assert(
  formatMiniExamPeriod('2026-12-07', '2026-12-20T17:00:00.000Z') === '7–21 Des 2026',
  'Advanced should display its activation period as December 7–21.',
)
assert(getInitialMiniExamAnchor(new Date('2027-01-04T04:00:00.000Z')) === '2026-12-07', 'The initial anchor should remain fixed regardless of the run date.')
assert(isMiniExamPreGenerationWindow(new Date('2026-12-06T16:00:00.000Z')), 'Pre-generation should run Sunday at 23:00 WIB.')
assert(!isMiniExamPreGenerationWindow(new Date('2026-12-06T15:59:00.000Z')), 'Pre-generation should not start before 23:00 WIB.')
assert(!isMiniExamPreGenerationWindow(new Date('2026-12-07T16:00:00.000Z')), 'Pre-generation should not run on Monday.')
const sundayUpcoming = getUpcomingMiniExamSchedules('2026-12-07', new Date('2026-12-06T16:00:00.000Z'))
assert(sundayUpcoming.length === 12, 'Sunday pre-generation should forecast the next scheduled missions, including fortnightly Advanced.')
assert(sundayUpcoming.filter(schedule => schedule.level === 'advanced').every(schedule => schedule.periodStart === '2026-12-07'))
const mondayUpcoming = getUpcomingMiniExamSchedules('2026-12-07', new Date('2026-12-06T17:00:00.000Z'))
assert(mondayUpcoming.filter(schedule => schedule.level === 'advanced').every(schedule => schedule.periodStart === '2026-12-21'))
const delayedCurrent = getMiniExamSchedulesForDisplay(
  '2026-12-07',
  new Date('2026-12-06T18:39:21.898Z'),
  new Set(),
  'bahasa-indonesia',
)
assert(delayedCurrent.length === 3, 'Unpublished missions for the current cycle should be shown before future cycles.')
assert(delayedCurrent.every(schedule => schedule.periodStart === '2026-12-07'), 'A delayed current cycle must not be hidden by next week.')
assert(delayedCurrent.every(schedule => schedule.isDelayed), 'A scheduled mission whose release time has passed should not be labeled as upcoming.')
const publishedCurrent = getMiniExamSchedulesForDisplay(
  '2026-12-07',
  new Date('2026-12-06T18:39:21.898Z'),
  new Set(['mini-exam:advanced:bahasa-inggris:2026-12-07']),
  'bahasa-inggris',
)
assert(
  publishedCurrent.find(schedule => schedule.level === 'advanced')?.periodStart === '2026-12-21',
  'A published current Advanced mission should show the next fortnightly cycle.',
)
assert(
  publishedCurrent.find(schedule => schedule.level === 'advanced')?.isDelayed === false,
  'A future Advanced cycle should remain labeled as upcoming.',
)

const schedules = buildMiniExamSchedules('2026-12-07', '2026-12-21')
assert(schedules.length === 32, 'The three-week schedule should include weekly and fortnightly missions for four domains.')
const firstFundamental = schedules.find(schedule => schedule.level === 'fundamental' && schedule.domainId === 'matematika')
const firstIntermediate = schedules.find(schedule => schedule.level === 'intermediate' && schedule.domainId === 'matematika')
const firstAdvanced = schedules.find(schedule => schedule.level === 'advanced' && schedule.periodStart === '2026-12-07')
const secondWeekAdvanced = schedules.find(schedule => schedule.level === 'advanced' && schedule.periodStart === '2026-12-14')
const thirdWeekAdvanced = schedules.find(schedule => schedule.level === 'advanced' && schedule.periodStart === '2026-12-21')
assert(firstFundamental?.deadlineAt.toISOString() === '2026-12-09T16:59:59.999Z', 'Fundamental deadline should be Wednesday 23:59 WIB.')
assert(firstIntermediate?.deadlineAt.toISOString() === '2026-12-14T16:59:59.999Z', 'Intermediate deadline should be Monday at 23:59 WIB seven days after publication.')
assert(firstAdvanced?.deadlineAt.toISOString() === '2026-12-21T16:59:59.999Z', 'Advanced deadline should be Monday at 23:59 WIB fourteen days after publication.')
assert(!secondWeekAdvanced && Boolean(thirdWeekAdvanced), 'Advanced missions should publish every other Monday from the anchor.')
const lateStatus = getMiniExamStatus({
  availableAt: new Date('2026-12-07T00:00:00.000Z'),
  deadlineAt: new Date('2026-12-09T16:59:59.999Z'),
}, new Date('2026-12-09T17:00:00.000Z'))
assert(lateStatus.status === 'overdue' && lateStatus.overdueDays === 1, 'An unfinished mission should show the first overdue day immediately after its deadline.')
const completedLate = getMiniExamStatus({
  availableAt: new Date('2026-12-07T00:00:00.000Z'),
  deadlineAt: new Date('2026-12-09T16:59:59.999Z'),
  attemptStatus: 'completed',
}, new Date('2026-12-12T00:00:00.000Z'))
assert(completedLate.status === 'completed', 'Late submissions should remain completed.')
assert(gradeMiniExam(2, 3).score === 66.67, 'Mini Exam scoring should use correct answers divided by total questions.')
expectThrow(() => gradeMiniExam(4, 3), 'Invalid score counts must be rejected.')

const material = materials.find(item => item.tier === 'fundamental' && item.domain !== 'Matematika')
assert(material, 'At least one non-mathematics Fundamental material should exist.')
const target: MiniExamGenerationTarget = { material, difficulty: 'easy' as MiniExamDifficulty, count: 5 }
const validQuestions = Array.from({ length: 5 }, (_, index) => {
  const correctOption = (['A', 'B', 'C', 'D', 'E'] as MiniExamOptionId[])[index]
  return {
    material_id: material.id,
    difficulty: 'easy',
    question: `Pertanyaan uji unik nomor ${index + 1}?`,
    options: ['A', 'B', 'C', 'D', 'E'].map(id => ({
      id,
      text: `Pilihan ${id} untuk nomor ${index + 1}`,
    })),
    correct_option: correctOption,
    concept: 'Konsep dasar yang relevan',
    explanation: 'Pembahasan lengkap yang menjelaskan alasan jawaban benar.',
    distractor_rationales: Object.fromEntries(
      ['A', 'B', 'C', 'D', 'E']
        .filter(id => id !== correctOption)
        .map(id => [id, `Kesalahan umum pada opsi ${id}.`]),
    ),
  }
})
const payload = {
  candidates: [{
    content: {
      parts: [{ text: JSON.stringify({ questions: validQuestions }) }],
    },
  }],
}
assert(validateMiniExamQuestionPayload(payload, [target]).length === 5, 'A complete five-option question set should pass generation validation.')
const mathematicsMaterial = materials.find(item => item.domain === 'Matematika' && item.tier === 'fundamental')
assert(mathematicsMaterial, 'A Fundamental mathematics material should exist.')
const mathematicsTarget: MiniExamGenerationTarget = { material: mathematicsMaterial, difficulty: 'easy', count: 5 }
const mathematicsQuestions = validQuestions.map((question, index) => ({
  ...question,
  material_id: mathematicsMaterial.id,
  question: `Hitung \\(2\\frac{1}{3}+\\frac{3}{4}\\). Varian ${index + 1}.`,
  options: question.options.map(option => ({ ...option, text: `\\(\\frac{${index + 1}}{${option.id.charCodeAt(0) - 64}}\\)` })),
  explanation: 'Samakan penyebut: \\(2\\frac{1}{3}=\\frac{7}{3}\\), lalu jumlahkan dengan \\(\\frac{3}{4}\\).',
  distractor_rationales: Object.fromEntries(
    Object.keys(question.distractor_rationales).map(id => [id, `Kesalahan operasi pada \\(\\frac{${index + 1}}{${id.charCodeAt(0) - 64}}\\).`]),
  ),
}))
assert(
  validateMiniExamQuestionPayload({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: mathematicsQuestions }) }] } }],
  }, [mathematicsTarget]).length === 5,
  'Mathematics questions with valid mixed-fraction LaTeX should pass validation.',
)
const plainMixedFraction = structuredClone(mathematicsQuestions)
plainMixedFraction[0].question = 'Hitung 2 1/3 + 3/4. Varian pertama.'
expectThrow(
  () => validateMiniExamQuestionPayload({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: plainMixedFraction }) }] } }],
  }, [mathematicsTarget]),
  'Mathematics questions must not contain plain-text fractions.',
)
const invalidLatex = structuredClone(mathematicsQuestions)
invalidLatex[0].question = 'Hitung \\(\\frac{1}{2\\). Varian pertama.'
expectThrow(
  () => validateMiniExamQuestionPayload({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: invalidLatex }) }] } }],
  }, [mathematicsTarget]),
  'Invalid LaTeX expressions must fail generation validation.',
)
const fourOptions = structuredClone(validQuestions)
fourOptions[0].options.pop()
expectThrow(
  () => validateMiniExamQuestionPayload({ candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: fourOptions }) }] } }] }, [target]),
  'Questions with fewer than five options must be rejected.',
)
const repeatedOptions = structuredClone(validQuestions)
repeatedOptions[0].options[1].text = repeatedOptions[0].options[0].text
expectThrow(
  () => validateMiniExamQuestionPayload({ candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: repeatedOptions }) }] } }] }, [target]),
  'Duplicate options must be rejected.',
)
const unevenAnswers = validQuestions.map(question => ({
  ...question,
  correct_option: 'A',
  distractor_rationales: Object.fromEntries(
    ['B', 'C', 'D', 'E'].map(id => [id, `Kesalahan operasi pada opsi ${id}.`]),
  ),
}))
const balancedAnswers = validateMiniExamQuestionPayload(
  { candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: unevenAnswers }) }] } }] },
  [target],
)
assert(
  new Set(balancedAnswers.map(question => question.correctOption)).size === 5,
  'The generator should redistribute answer positions while preserving valid questions.',
)
assert(
  balancedAnswers.map(question => question.options.find(option => option.id === question.correctOption)?.text)
    .every((text, index) => text === validQuestions[index]?.options[0]?.text),
  'Rebalancing answer positions should keep the correct answer text attached to its key.',
)

const previousGeminiKey = process.env.GEMINI_API_KEY
const previousBackupKey = process.env.GEMINI_BACKUP_API_KEY
const previousGeminiModel = process.env.GEMINI_MODEL
process.env.GEMINI_API_KEY = 'test-key-not-sent'
process.env.GEMINI_BACKUP_API_KEY = ''
process.env.GEMINI_MODEL = 'test-model'
let mockedGeminiCalls = 0
try {
  const generated = await generateMiniExamQuestions([target], {
    fetchImpl: async (_input, init) => {
      mockedGeminiCalls++
      const requestBody = JSON.parse(String(init?.body)) as {
        generationConfig?: { responseSchema?: { type?: string } }
      }
      assert(requestBody.generationConfig?.responseSchema?.type === 'OBJECT', 'Generation and review requests should use structured output schemas.')
      const responseData = mockedGeminiCalls === 1
        ? { questions: validQuestions }
        : { reviews: validQuestions.map((_, index) => ({ index: index + 1, valid: true, issues: [] })) }
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify(responseData) }] } }],
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    },
  })
  assert(mockedGeminiCalls === 2, 'The question batch should be generated and independently reviewed.')
  assert(generated.questions.length === target.count, 'Structured Mini Exam generation should return the requested question count.')
} finally {
  if (previousGeminiKey === undefined) delete process.env.GEMINI_API_KEY
  else process.env.GEMINI_API_KEY = previousGeminiKey
  if (previousBackupKey === undefined) delete process.env.GEMINI_BACKUP_API_KEY
  else process.env.GEMINI_BACKUP_API_KEY = previousBackupKey
  if (previousGeminiModel === undefined) delete process.env.GEMINI_MODEL
  else process.env.GEMINI_MODEL = previousGeminiModel
}

console.log('Mini Exam source, scheduling, structured generation, scoring, and PILGAN validation tests passed.')
