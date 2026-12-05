import assert from 'node:assert/strict'
import katex from 'katex'
import { validateGeneratedMateri } from '../server/services/materi-generation'
import { isEquationTableColumn, normalizeMateriText, tokenizeMateriText } from '../app/utils/materiText'

const equations = [
  String.raw`\begin{aligned}2x+3y&=8\\3x+y&=5\end{aligned}`,
  String.raw`\begin{bmatrix}a_1&b_1\\a_2&b_2\end{bmatrix}\begin{bmatrix}x\\y\end{bmatrix}=\begin{bmatrix}c_1\\c_2\end{bmatrix}`,
  String.raw`D=\begin{vmatrix}2&3\\3&1\end{vmatrix}`,
  String.raw`\begin{aligned}D&=\begin{vmatrix}2&3\\3&1\end{vmatrix}\\&=(2)(1)-(3)(3)\\&=2-9\\&=-7\end{aligned}`,
  String.raw`D_x=\begin{vmatrix}8&3\\5&1\end{vmatrix}\qquad D_y=\begin{vmatrix}2&8\\3&5\end{vmatrix}`,
  String.raw`\begin{aligned}D_x&=\begin{vmatrix}8&3\\5&1\end{vmatrix}\\&=(8)(1)-(5)(3)\\&=8-15\\&=-7\end{aligned}`,
  String.raw`\begin{aligned}D_y&=\begin{vmatrix}2&8\\3&5\end{vmatrix}\\&=(2)(5)-(3)(8)\\&=10-24\\&=-14\end{aligned}`,
  String.raw`x=\frac{D_x}{D}=\frac{-7}{-7}=1,\quad y=\frac{D_y}{D}=2`,
  String.raw`x=\sqrt{25}=5,\quad a^2+b^2=c^2`,
  String.raw`\begin{array}{c|cc}&X&Y\\\hline\text{Persamaan 1}&2&3\\\text{Persamaan 2}&3&1\end{array}`,
  String.raw`\boxed{x=1,\quad y=2}`,
  String.raw`V = s^3`,
  String.raw`V = p \times l \times t`,
  String.raw`V = \text{Luas Alas} \times tinggi`,
  String.raw`V = \frac{1}{3} \times \text{Luas Alas} \times tinggi`,
  String.raw`V = \pi r^2 t`,
  String.raw`V = \frac{1}{3} \pi r^2 t`,
  String.raw`V = \frac{4}{3} \pi r^3`,
]

for (const equation of equations) {
  const html = katex.renderToString(equation, { throwOnError: true, trust: false, displayMode: true })
  assert.match(html, /class="katex/)
  assert.doesNotMatch(html, /katex-error/)
}

const legacySteps = String.raw`Langkah 1: Tuliskan sistem persamaan.\nPersamaan 1: \(2x+3y=7\)\n\nLangkah 2: Pastikan \(D \neq 0\).`
const normalizedSteps = normalizeMateriText(legacySteps)
assert.equal((normalizedSteps.match(/\n/g) || []).length, 3, 'escaped newlines become actual line breaks')
assert.ok(normalizedSteps.includes(String.raw`D \neq 0`), 'LaTeX commands beginning with \\n must remain intact')
assert.equal(normalizeMateriText(String.raw`Baris satu\nbaris dua`), 'Baris satu\nbaris dua')
const stepSegments = tokenizeMateriText(legacySteps)
assert.equal(stepSegments.filter(segment => segment.type === 'break').length, 3)
assert.equal(stepSegments.filter(segment => segment.type === 'equation').length, 2)
assert.ok(tokenizeMateriText(String.raw`**26\text{ cm}**`).some(segment => segment.type === 'equation'))
assert.ok(tokenizeMateriText(String.raw`\begin{aligned}x&=1\\y&=2\end{aligned}`).some(segment => segment.type === 'equation' && segment.display))
assert.equal(isEquationTableColumn(['Nama Bangun Ruang', 'Rumus Volume'], 1), true)
assert.equal(isEquationTableColumn(['Nama Bangun Ruang', 'Rumus Volume'], 0), false)
assert.equal(isEquationTableColumn(['Konsep', 'Keterangan'], 1), false)

const lesson = validateGeneratedMateri({
  title: 'Uji notasi',
  intro: 'Sistem linear.',
  objectives: [],
  blocks: [
    { type: 'formula', heading: 'Determinan', formula: String.raw`D=\begin{vmatrix}2&3\\3&1\end{vmatrix}` },
    { type: 'diagram', heading: 'Segitiga', svg: '<svg viewBox="0 0 100 80"><path d="M1 1L90 1L1 70Z"/></svg>' },
    { type: 'example', heading: 'Cramer', question: String.raw`\(2x+3y=8\)`, solution: String.raw`\(D=-7\)`, answer: String.raw`\(x=1,\ y=2\)` },
    { type: 'practice', heading: 'Latihan', questions: [{ question: 'Tentukan nilai x dan y.' }] },
  ],
})
assert.equal(lesson.contentData.blocks[1]?.type, 'diagram')
assert.throws(() => validateGeneratedMateri({
  title: 'SVG invalid',
  intro: 'Intro',
  blocks: [
    { type: 'diagram', heading: 'Invalid', svg: '<img src=x onerror=alert(1)>' },
    { type: 'example', heading: 'Contoh', question: 'q', solution: 's', answer: 'a' },
    { type: 'practice', heading: 'Latihan', questions: [{ question: 'q' }] },
  ],
}))

console.log(`Math renderer validated ${equations.length} equation formats and SVG lesson schema.`)
