import assert from 'node:assert/strict'
import {
  createFolderSlug,
  getMateriFolderContext,
  isFolderInBranch,
  parseMateriContentData,
  validateMateriDescription,
  validateMateriContent,
  validateMateriDepth,
  validateMateriLanguage,
  validateMateriTopic,
} from '../server/utils/materi'
import { repairJsonStringBackslashes, validateGeneratedMateri } from '../server/services/materi-generation'
import { validateMateriLatex } from '../server/utils/materi-latex'
import { tokenizeMateriText } from '../app/utils/materiText'

const lesson = validateMateriContent({
  contentType: 'lesson',
  title: 'Teorema Pythagoras',
  contentData: { intro: 'Hubungan sisi segitiga siku-siku.' },
})
assert.equal(lesson.contentType, 'lesson')
assert.equal(lesson.title, 'Teorema Pythagoras')
assert.throws(() => validateMateriContent({
  contentType: 'vocabulary',
  title: 'Tidak boleh masuk Materi',
  contentData: {},
}))
assert.throws(() => validateMateriContent({
  contentType: 'lesson',
  title: 'Pythagoras',
  contentData: { text: 'x'.repeat(100_001) },
}))
assert.throws(() => validateMateriContent({
  contentType: 'lesson',
  title: 'Rumus tidak lengkap',
  contentData: { intro: String.raw`Bentuk \( \frac{a}{b}` },
}))
assert.match(createFolderSlug('Fisika Dasar', '12345678-0000'), /^fisika-dasar-12345678$/)
assert.deepEqual(parseMateriContentData('{"intro":"dasar"}'), { intro: 'dasar' })
assert.equal(validateMateriTopic('Metode Cramer SPLDV'), 'Metode Cramer SPLDV')
assert.throws(() => validateMateriTopic('AI'))
assert.equal(validateMateriDescription('Fokus pada contoh soal.'), 'Fokus pada contoh soal.')
assert.equal(validateMateriDescription('  '), null)
assert.throws(() => validateMateriDescription('x'.repeat(1001)))
assert.throws(() => validateMateriDescription(42))
assert.equal(validateMateriDepth(undefined), 'intermediate')
assert.equal(validateMateriDepth('deep'), 'deep')
assert.throws(() => validateMateriDepth('expert'))
assert.equal(validateMateriLanguage('English'), 'English')
assert.deepEqual(getMateriFolderContext([
  { folderId: 'root', parentFolderId: null, name: 'Fisika', description: 'Konsep dasar.' },
  { folderId: 'child', parentFolderId: 'root', name: 'Gelombang', description: 'Materi gelombang.' },
], 'child'), {
  subjectName: 'Fisika',
  folderPath: 'Fisika / Gelombang',
  description: 'Konsep dasar.\nMateri gelombang.',
})
assert.equal(getMateriFolderContext([
  { folderId: 'math', parentFolderId: 'missing', name: 'Matematika' },
], 'math'), null)
assert.deepEqual(validateMateriLatex({
  intro: String.raw`Pecahan \( \frac{4}{3} \) dan akar \(\sqrt{x^2+y^2}\).`,
  blocks: [{ type: 'formula', formula: String.raw`\sum_{i=1}^{n} i` }],
}), [])
assert.deepEqual(validateMateriLatex({ intro: 'Harga $5 tidak perlu ditafsir sebagai rumus.' }), [])
assert.deepEqual(validateMateriLatex({ intro: '$x^2 + 1$' }), [])
assert.ok(validateMateriLatex({ intro: String.raw`Rumus \( \frac{4}{3}` }).length)
assert.ok(validateMateriLatex({ intro: String.raw`Rumus \frac{4}{3}` }).length)
assert.ok(validateMateriLatex({ intro: 'Rumus /frac43' }).length)
assert.ok(tokenizeMateriText(String.raw`Rumus /frac43 selesai.`).some(segment => segment.type === 'math-error'))
assert.equal(tokenizeMateriText(String.raw`Rumus /frac43 selesai.`).some(segment => segment.value?.includes('/frac')), false)
assert.equal(tokenizeMateriText('Harga $5 per satuan.').some(segment => segment.type === 'math-error'), false)
const rawJsonLatex = String.raw`{"formula":"\frac{4}{3}"}`
assert.equal(JSON.parse(repairJsonStringBackslashes(rawJsonLatex)).formula, String.raw`\frac{4}{3}`)
assert.equal(isFolderInBranch([
  { folderId: 'math', parentFolderId: null, slug: 'matematika' },
  { folderId: 'topic', parentFolderId: 'math', slug: 'metode-cramer' },
], 'topic', 'matematika'), true)
assert.equal(isFolderInBranch([
  { folderId: 'math', parentFolderId: null, slug: 'matematika' },
  { folderId: 'biology', parentFolderId: null, slug: 'biologi' },
], 'biology', 'matematika'), false)
const generated = validateGeneratedMateri({
  title: 'Metode Cramer SPLDV',
  intro: 'Metode determinan untuk menyelesaikan sistem linear dua variabel.',
  objectives: ['Menghitung determinan utama.'],
  blocks: [
    { type: 'formula', heading: 'Rumus', formula: 'x = Dx / D' },
    { type: 'example', heading: 'Contoh', question: 'Hitung D.', solution: 'Substitusikan koefisien.', answer: 'D' },
    { type: 'steps', heading: 'Langkah', steps: ['Hitung D.', 'Hitung Dx dan Dy.'] },
    { type: 'practice', heading: 'Latihan', questions: [{ question: 'Hitung D.', answer: '2', explanation: 'Determinannya 2.' }] },
    { type: 'table', heading: 'Koefisien', headers: ['x', 'y'], rows: [['2', '1']] },
  ],
})
assert.equal(generated.contentData.generatedBy, 'ai')
assert.equal(generated.contentData.blocks.length, 5)
assert.throws(() => validateGeneratedMateri({
  title: 'Tidak valid',
  intro: 'Tidak ada blok yang dapat dirender.',
  blocks: [{ type: 'unknown', heading: 'Blok' }],
}))
console.log('Materi validation tests passed.')
