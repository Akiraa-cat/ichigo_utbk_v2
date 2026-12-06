import { getGeminiConfig } from './vocabulary-enrichment'
import { validateMateriLatex } from '../utils/materi-latex'
import type { MateriDepth, MateriFolderContext } from '../utils/materi'

export interface GeneratedMateriLesson {
  title: string
  contentData: {
    intro: string
    objectives: string[]
    blocks: Record<string, unknown>[]
    verificationNote: string
    generatedBy: 'ai'
    mathReviewStatus: 'verified' | 'review_required'
    generationContext?: {
      subjectName: string
      folderPath: string
      depth: MateriDepth
      language: string
    }
  }
}

interface MateriGenerationOptions {
  description?: string | null
  depth?: MateriDepth
  language?: string
  context?: MateriFolderContext
  revision?: {
    title: string
    contentData: unknown
    instructions: string
    scope: 'whole' | 'section'
    sectionIndex?: number
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function requiredText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw new Error(`Invalid generated lesson field: ${field}.`)
  }
  return value.trim()
}

function optionalText(value: unknown, field: string, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  return requiredText(value, field, maxLength)
}

function validateBlock(value: unknown, index: number): Record<string, unknown> {
  if (!isRecord(value) || typeof value.type !== 'string') {
    throw new Error(`Invalid generated lesson block ${index + 1}.`)
  }
  const heading = requiredText(value.heading, `blocks[${index}].heading`, 180)
  switch (value.type) {
    case 'text':
      return { type: 'text', heading, body: requiredText(value.body, `blocks[${index}].body`, 5000) }
    case 'formula':
      {
        const caption = optionalText(value.caption, `blocks[${index}].caption`, 1000)
        return {
          type: 'formula',
          heading,
          formula: requiredText(value.formula, `blocks[${index}].formula`, 1000),
          ...(caption ? { caption } : {}),
        }
      }
    case 'example':
      return {
        type: 'example',
        heading,
        question: requiredText(value.question, `blocks[${index}].question`, 2000),
        solution: requiredText(value.solution, `blocks[${index}].solution`, 5000),
        answer: requiredText(value.answer, `blocks[${index}].answer`, 1000),
      }
    case 'steps': {
      if (!Array.isArray(value.steps) || value.steps.length < 2 || value.steps.length > 12) {
        throw new Error(`Invalid generated lesson block ${index + 1} steps.`)
      }
      return {
        type: 'steps',
        heading,
        steps: value.steps.map((step, stepIndex) => requiredText(step, `blocks[${index}].steps[${stepIndex}]`, 1500)),
      }
    }
    case 'practice': {
      if (!Array.isArray(value.questions) || !value.questions.length || value.questions.length > 10) {
        throw new Error(`Invalid generated lesson block ${index + 1} questions.`)
      }
      return {
        type: 'practice',
        heading,
        questions: value.questions.map((question, questionIndex) => {
          if (!isRecord(question)) throw new Error(`Invalid generated lesson question ${questionIndex + 1}.`)
          const answer = optionalText(question.answer, `blocks[${index}].questions[${questionIndex}].answer`, 1000)
          const explanation = optionalText(question.explanation, `blocks[${index}].questions[${questionIndex}].explanation`, 2500)
          return {
            question: requiredText(question.question, `blocks[${index}].questions[${questionIndex}].question`, 2000),
            ...(answer ? { answer } : {}),
            ...(explanation ? { explanation } : {}),
          }
        }),
      }
    }
    case 'table': {
      if (!Array.isArray(value.headers) || value.headers.length < 2 || value.headers.length > 6
        || !Array.isArray(value.rows) || !value.rows.length || value.rows.length > 20) {
        throw new Error(`Invalid generated lesson table ${index + 1}.`)
      }
      const headers = value.headers.map((header, headerIndex) => requiredText(header, `blocks[${index}].headers[${headerIndex}]`, 120))
      const rows = value.rows.map((row, rowIndex) => {
        if (!Array.isArray(row) || row.length !== headers.length) throw new Error(`Invalid generated lesson table row ${rowIndex + 1}.`)
        return row.map((cell, cellIndex) => requiredText(cell, `blocks[${index}].rows[${rowIndex}][${cellIndex}]`, 500))
      })
      return { type: 'table', heading, headers, rows }
    }
    case 'right_triangle': {
      if (!isRecord(value.labels)) throw new Error(`Invalid generated lesson triangle ${index + 1}.`)
      return {
        type: 'right_triangle',
        labels: {
          a: requiredText(value.labels.a, `blocks[${index}].labels.a`, 40),
          b: requiredText(value.labels.b, `blocks[${index}].labels.b`, 40),
          c: requiredText(value.labels.c, `blocks[${index}].labels.c`, 40),
        },
      }
    }
    case 'diagram': {
      const svg = requiredText(value.svg, `blocks[${index}].svg`, 20_000)
      if (!/^<svg(?:\s|>)/i.test(svg) || !/<\/svg>\s*$/i.test(svg)) {
        throw new Error(`Invalid generated lesson SVG diagram ${index + 1}.`)
      }
      const caption = optionalText(value.caption, `blocks[${index}].caption`, 1000)
      return { type: 'diagram', heading, svg, ...(caption ? { caption } : {}) }
    }
    case 'conversation': {
      if (!Array.isArray(value.dialogue) || value.dialogue.length < 2 || value.dialogue.length > 20) {
        throw new Error(`Invalid generated lesson conversation ${index + 1}.`)
      }
      const dialogue = value.dialogue.map((line, lineIndex) => {
        if (!isRecord(line)) throw new Error(`Invalid generated lesson dialogue ${lineIndex + 1}.`)
        return {
          speaker: requiredText(line.speaker, `blocks[${index}].dialogue[${lineIndex}].speaker`, 80),
          text: requiredText(line.text, `blocks[${index}].dialogue[${lineIndex}].text`, 1500),
        }
      })
      const notes = optionalText(value.notes, `blocks[${index}].notes`, 3000)
      return { type: 'conversation', heading, dialogue, ...(notes ? { notes } : {}) }
    }
    case 'case_study':
      return {
        type: 'case_study',
        heading,
        scenario: requiredText(value.scenario, `blocks[${index}].scenario`, 3000),
        analysis: requiredText(value.analysis, `blocks[${index}].analysis`, 5000),
        ...(optionalText(value.conclusion, `blocks[${index}].conclusion`, 1500)
          ? { conclusion: optionalText(value.conclusion, `blocks[${index}].conclusion`, 1500) }
          : {}),
      }
    default:
      throw new Error(`Unsupported generated lesson block type: ${value.type}.`)
  }
}

export function validateGeneratedMateri(value: unknown): GeneratedMateriLesson {
  if (!isRecord(value) || !Array.isArray(value.blocks) || value.blocks.length < 3 || value.blocks.length > 20) {
    throw new Error('Invalid generated lesson structure.')
  }
  const objectives = value.objectives === undefined ? [] : value.objectives
  if (!Array.isArray(objectives) || objectives.length > 8) throw new Error('Invalid generated lesson objectives.')
  const blocks = value.blocks.map(validateBlock)
  const contentData: GeneratedMateriLesson['contentData'] = {
    intro: requiredText(value.intro, 'intro', 3000),
    objectives: objectives.map((objective, index) => requiredText(objective, `objectives[${index}]`, 500)),
    blocks,
    verificationNote: optionalText(value.verificationNote, 'verificationNote', 500)
      || 'Materi ini dibuat dengan AI dan belum diverifikasi. Periksa kembali ketepatan isinya sebelum digunakan.',
    generatedBy: 'ai',
    mathReviewStatus: 'verified',
  }
  const mathErrors = validateMateriLatex(contentData)
  if (mathErrors.length) throw new Error(`Validasi matematika gagal: ${mathErrors.slice(0, 3).join(' ')}`)
  const result = {
    title: requiredText(value.title, 'title', 180),
    contentData,
  }
  if (JSON.stringify(result).length > 100_000) throw new Error('Generated lesson is too large.')
  return result
}

function extractJson(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try {
    return JSON.parse(repairJsonStringBackslashes(cleaned))
  } catch (repairError) {
    try {
      return JSON.parse(cleaned)
    } catch {
      throw repairError
    }
  }
}

export function repairJsonStringBackslashes(text: string): string {
  let insideString = false
  let escaped = false
  let result = ''

  for (let index = 0; index < text.length; index++) {
    const char = text[index]!
    if (!insideString) {
      if (char === '"') insideString = true
      result += char
      continue
    }

    if (escaped) {
      escaped = false
      if ('"\\/'.includes(char)) {
        result += char
      } else if (char === 'u' && /^[0-9a-fA-F]{4}$/.test(text.slice(index + 1, index + 5))) {
        result += char
      } else if ('bfnrt'.includes(char)) {
        result += `\\${char}`
      } else {
        result += `\\${char}`
      }
      continue
    }

    if (char === '\\') {
      escaped = true
      result += char
      continue
    }
    if (char === '"') insideString = false
    result += char
  }

  return result
}

async function requestGeminiText(
  requestText: string,
  apiKey: string,
  model: string,
  signal: AbortSignal,
): Promise<string> {
  let response: Response | null = null
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
          signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: requestText }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.15, maxOutputTokens: 8192 },
          }),
        },
      )
    } catch (fetchError) {
      if (attempt < 2 && !signal.aborted) {
        await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 1800))
        continue
      }
      throw fetchError
    }
    if (response.ok) break
    if (attempt < 2 && [429, 502, 503, 504].includes(response.status)) {
      await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 1800))
      continue
    }
    let providerMessage = ''
    try {
      const providerPayload = await response.json() as { error?: { message?: unknown } }
      if (typeof providerPayload.error?.message === 'string') {
        providerMessage = providerPayload.error.message.replace(/\s+/g, ' ').slice(0, 240)
      }
    } catch {
      providerMessage = ''
    }
    const publicMessage = response.status === 401 || response.status === 403
      ? 'Konfigurasi layanan AI ditolak oleh provider. Periksa GEMINI_API_KEY.'
      : response.status === 404
        ? 'Model Gemini yang dikonfigurasi tidak tersedia.'
        : response.status === 429
          ? 'Batas permintaan Gemini tercapai. Coba lagi beberapa saat.'
          : 'Gemini API menolak permintaan atau tidak dapat memproses materi.'
    const error = new Error(publicMessage)
    Object.assign(error, {
      statusCode: response.status === 429 ? 429 : 502,
      providerStatus: response.status,
      providerMessage,
    })
    throw error
  }
  if (!response?.ok) {
    const error = new Error('Layanan Gemini sedang overload. Coba lagi beberapa saat.')
    Object.assign(error, { statusCode: 503 })
    throw error
  }
  const payload: unknown = await response.json()
  const candidates = (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates
  const resultText = candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim()
  if (!resultText) {
    const error = new Error('Gemini tidak mengembalikan konten materi.')
    Object.assign(error, { statusCode: 502 })
    throw error
  }
  return resultText
}

function applySectionRevision(
  generated: GeneratedMateriLesson,
  revision: NonNullable<MateriGenerationOptions['revision']>,
): GeneratedMateriLesson {
  if (revision.scope !== 'section') return generated
  const oldContent = isRecord(revision.contentData) ? revision.contentData : {}
  const oldBlocks = Array.isArray(oldContent.blocks) ? oldContent.blocks : []
  const sectionIndex = revision.sectionIndex
  if (sectionIndex === undefined || sectionIndex < 0 || sectionIndex >= oldBlocks.length) {
    throw new Error('Bagian materi yang dipilih sudah tidak tersedia.')
  }
  const replacement = generated.contentData.blocks[sectionIndex]
  if (!replacement) throw new Error('AI tidak mengembalikan bagian materi yang dipilih.')
  const updatedBlocks = [...oldBlocks]
  updatedBlocks[sectionIndex] = replacement
  const contentData = {
    ...oldContent,
    blocks: updatedBlocks,
    generatedBy: 'ai',
  } as GeneratedMateriLesson['contentData']
  const mathReviewStatus = validateMateriLatex(contentData).length ? 'review_required' : 'verified'
  return {
    title: revision.title,
    contentData: { ...contentData, mathReviewStatus },
  }
}

function addGenerationContext(
  generated: GeneratedMateriLesson,
  context: MateriFolderContext | undefined,
  depth: MateriDepth,
  language: string,
): GeneratedMateriLesson {
  return {
    ...generated,
    contentData: {
      ...generated.contentData,
      generationContext: {
        subjectName: context?.subjectName || 'Umum',
        folderPath: context?.folderPath || context?.subjectName || 'Umum',
        depth,
        language,
      },
    },
  }
}

export async function generateMateriLesson(
  topic: string,
  { description, depth = 'intermediate', language = 'Bahasa Indonesia', context, revision }: MateriGenerationOptions = {},
): Promise<GeneratedMateriLesson> {
  const { apiKey, model } = getGeminiConfig()
  if (!apiKey) {
    const error = new Error('Layanan generator AI belum dikonfigurasi.')
    Object.assign(error, { statusCode: 503 })
    throw error
  }

  const requestText = [
    `Kamu adalah pengajar ahli untuk bidang ilmu "${context?.subjectName || 'Umum'}". Gunakan bahasa "${language}".`,
    `Lokasi folder konteks: ${context?.folderPath || context?.subjectName || 'Umum'}. Deskripsi folder: ${context?.description || 'Tidak ada.'}`,
    `Buat materi pembelajaran yang benar, jelas, terstruktur dari dasar ke lanjutan dengan kedalaman ${depth}. Topik: ${topic}. Arahan pengguna: ${description || 'Tidak ada.'}`,
    'Sesuaikan struktur dengan bidang dan topik; jangan memaksakan rumus, percakapan, latihan, atau struktur yang tidak relevan. Materi perlu memiliki pengantar, konsep utama, contoh/penerapan yang relevan, dan rangkuman bila berguna. Jelaskan istilah penting dan bedakan konsep yang mudah tertukar.',
    'Jangan mengarang referensi atau sumber. Tambahkan percakapan/studi kasus bila membantu pemahaman. Hindari pengulangan dan klaim yang tidak dapat dipastikan.',
    'Jenis blok yang didukung: text, formula, example, steps, practice, table, diagram, conversation, case_study. Gunakan hanya yang relevan. Block formula menyimpan LaTeX tanpa delimiter; seluruh matematika pada teks lain harus memakai \\(...\\) untuk inline atau \\[...\\] untuk block.',
    'Jika memakai rumus, sintaks LaTeX harus valid. Gunakan \\frac, \\sqrt, ^, _ secara benar. Jangan menampilkan perintah LaTeX mentah di teks biasa. Dalam JSON, pastikan backslash LaTeX di-escape dengan benar agar setelah JSON diparse tetap utuh.',
    'Balas JSON saja berbentuk {"title":"...","intro":"...","objectives":["..."],"verificationNote":"...","blocks":[...]}. Gunakan string dan array yang sesuai schema.',
    'Blok text: {"type":"text","heading":"...","body":"..."}. Formula: {"type":"formula","heading":"...","formula":"...","caption":"..."}. Example: {"type":"example","heading":"...","question":"...","solution":"...","answer":"..."}.',
    'Steps: {"type":"steps","heading":"...","steps":["...","..."]}. Practice opsional: {"type":"practice","heading":"...","questions":[{"question":"...","answer":"...","explanation":"..."}]}.',
    'Table: {"type":"table","heading":"...","headers":["...","..."],"rows":[["...","..."]]}. Diagram opsional: {"type":"diagram","heading":"...","svg":"<svg viewBox=\\"0 0 320 200\\">...</svg>","caption":"..."}. SVG harus mandiri, tanpa script, style, event handler, href, foreignObject, atau resource eksternal.',
    'Conversation: {"type":"conversation","heading":"...","dialogue":[{"speaker":"...","text":"..."},{"speaker":"...","text":"..."}],"notes":"..."}. Case study: {"type":"case_study","heading":"...","scenario":"...","analysis":"...","conclusion":"..."}.',
    revision
      ? `Revisi ${revision.scope === 'section' ? `bagian ke-${(revision.sectionIndex || 0) + 1}` : 'seluruh materi'}. Pertahankan konteks dan jangan publikasikan. Judul lama: ${revision.title}. Materi lama: ${JSON.stringify(revision.contentData)}. Instruksi revisi: ${revision.instructions}. ${revision.scope === 'section' ? 'Ubah hanya bagian yang dipilih; keluarkan blok lain tetap utuh karena server akan menjaga bagian yang tidak dipilih.' : 'Pertahankan seluruh bagian penting yang masih benar.'}`
      : 'Buat materi baru yang proporsional terhadap topik.',
  ].join('\n')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 45_000)
  try {
    const resultText = await requestGeminiText(requestText, apiKey, model, controller.signal)
    try {
      const generated = validateGeneratedMateri(extractJson(resultText))
      return addGenerationContext(
        revision ? applySectionRevision(generated, revision) : generated,
        context,
        depth,
        language,
      )
    } catch (initialError) {
      const detail = initialError instanceof Error ? initialError.message : 'Respons AI tidak valid.'
      const repairText = [
        'Perbaiki JSON materi berikut agar valid sesuai instruksi sistem. Pertahankan makna dan isi yang benar; jangan mengarang sumber.',
        `Instruksi awal dan konteks bidang: ${requestText}`,
        `Masalah validasi: ${detail}`,
        `Respons yang perlu diperbaiki: ${resultText.slice(0, 90_000)}`,
      ].join('\n')
      try {
        const repairedText = await requestGeminiText(repairText, apiKey, model, controller.signal)
        const repaired = validateGeneratedMateri(extractJson(repairedText))
        return addGenerationContext(
          revision ? applySectionRevision(repaired, revision) : repaired,
          context,
          depth,
          language,
        )
      } catch (repairError) {
        const repairDetail = repairError instanceof Error ? repairError.message : 'Perbaikan materi tidak berhasil.'
        const error = new Error(`Materi belum lolos validasi. Coba minta AI membuat ulang. ${repairDetail}`)
        Object.assign(error, { statusCode: 502, aiResponseIssue: repairDetail })
        throw error
      }
    }
  } catch (error) {
    if (error instanceof Error && 'statusCode' in error) throw error
    const failure = new Error(controller.signal.aborted
      ? 'Permintaan materi AI melewati batas waktu. Coba lagi.'
      : 'Tidak dapat terhubung ke layanan Gemini. Periksa koneksi server dan coba lagi.')
    Object.assign(failure, { statusCode: controller.signal.aborted ? 504 : 502 })
    throw failure
  } finally {
    clearTimeout(timeout)
  }
}
