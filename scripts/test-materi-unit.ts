import assert from 'node:assert/strict'
import {
  createFolderSlug,
  isFolderInBranch,
  parseMateriContentData,
  validateMateriDescription,
  validateMateriContent,
  validateMateriTopic,
} from '../server/utils/materi'
import { validateGeneratedMateri } from '../server/services/materi-generation'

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
assert.match(createFolderSlug('Fisika Dasar', '12345678-0000'), /^fisika-dasar-12345678$/)
assert.deepEqual(parseMateriContentData('{"intro":"dasar"}'), { intro: 'dasar' })
assert.equal(validateMateriTopic('Metode Cramer SPLDV'), 'Metode Cramer SPLDV')
assert.throws(() => validateMateriTopic('AI'))
assert.equal(validateMateriDescription('Fokus pada contoh soal.'), 'Fokus pada contoh soal.')
assert.equal(validateMateriDescription('  '), null)
assert.throws(() => validateMateriDescription('x'.repeat(1001)))
assert.throws(() => validateMateriDescription(42))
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
