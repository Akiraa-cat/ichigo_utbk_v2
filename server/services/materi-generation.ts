import { getGeminiConfig } from './vocabulary-enrichment'

export interface GeneratedMateriLesson {
  title: string
  contentData: {
    intro: string
    objectives: string[]
    blocks: Record<string, unknown>[]
    verificationNote: string
    generatedBy: 'ai'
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
    default:
      throw new Error(`Unsupported generated lesson block type: ${value.type}.`)
  }
}

export function validateGeneratedMateri(value: unknown): GeneratedMateriLesson {
  if (!isRecord(value) || !Array.isArray(value.blocks) || !value.blocks.length || value.blocks.length > 20) {
    throw new Error('Invalid generated lesson structure.')
  }
  const objectives = value.objectives === undefined ? [] : value.objectives
  if (!Array.isArray(objectives) || objectives.length > 8) throw new Error('Invalid generated lesson objectives.')
  const blocks = value.blocks.map(validateBlock)
  if (!blocks.some(block => block.type === 'example') || !blocks.some(block => block.type === 'practice')) {
    throw new Error('Generated lessons must include a worked example and practice questions.')
  }
  const contentData: GeneratedMateriLesson['contentData'] = {
    intro: requiredText(value.intro, 'intro', 3000),
    objectives: objectives.map((objective, index) => requiredText(objective, `objectives[${index}]`, 500)),
    blocks,
    verificationNote: optionalText(value.verificationNote, 'verificationNote', 500)
      || 'Materi ini dibuat dengan AI dan belum diverifikasi. Periksa kembali rumus serta pembahasannya.',
    generatedBy: 'ai',
  }
  const result = {
    title: requiredText(value.title, 'title', 180),
    contentData,
  }
  if (JSON.stringify(result).length > 100_000) throw new Error('Generated lesson is too large.')
  return result
}

function extractJson(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  return JSON.parse(cleaned)
}

export async function generateMateriLesson(
  topic: string,
  revision?: { title: string; contentData: unknown; instructions: string },
): Promise<GeneratedMateriLesson> {
  const { apiKey, model } = getGeminiConfig()
  if (!apiKey) {
    const error = new Error('Layanan generator AI belum dikonfigurasi.')
    Object.assign(error, { statusCode: 503 })
    throw error
  }

  const requestText = [
    'Kamu adalah tutor UTBK matematika dan penyunting materi ajar berbahasa Indonesia.',
    'Buat materi yang benar, runtut, dan relevan dengan topik. Periksa kembali setiap operasi dan jawaban matematika sebelum merespons.',
    'Jangan mengarang referensi, sumber, klaim verifikasi, atau kepastian ketika tidak yakin; tulis ketidakpastian pada verificationNote.',
    'Sesuaikan blok dengan topik. Gunakan hanya jenis blok: text, formula, example, steps, practice, table, right_triangle.',
    'Gunakan rumus sebagai teks biasa yang terbaca (unicode diperbolehkan), bukan HTML, SVG, Markdown mentah, atau kode.',
    'Balas JSON saja dengan bentuk: {"title":"...","intro":"...","objectives":["..."],"verificationNote":"...","blocks":[...]}',
    'Blok text: {"type":"text","heading":"...","body":"..."}.',
    'Blok formula: {"type":"formula","heading":"...","formula":"...","caption":"..."} (caption opsional).',
    'Blok example: {"type":"example","heading":"...","question":"...","solution":"langkah terperinci","answer":"..."}',
    'Blok steps: {"type":"steps","heading":"...","steps":["langkah 1","langkah 2"]}.',
    'Blok practice: {"type":"practice","heading":"...","questions":[{"question":"...","answer":"...","explanation":"..."}]}',
    'Blok table: {"type":"table","heading":"...","headers":["...","..."],"rows":[["...","..."]]}',
    'Blok right_triangle: {"type":"right_triangle","labels":{"a":"...","b":"...","c":"..."}}; gunakan hanya bila relevan.',
    'Materi harus memuat contoh beserta pembahasan dan latihan; objectives dan ringkasan boleh berupa blok text.',
    revision
      ? `Revisi hanya untuk draf berikut. Terapkan instruksi tanpa memublikasikan materi.\nTopik: ${topic}\nJudul sekarang: ${revision.title}\nMateri sekarang: ${JSON.stringify(revision.contentData)}\nInstruksi revisi: ${revision.instructions}`
      : `Topik: ${topic}`,
  ].join('\n')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 45_000)
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: requestText }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.15, maxOutputTokens: 8192 },
        }),
      },
    )
    if (!response.ok) {
      const error = new Error('AI gagal menghasilkan materi. Coba lagi beberapa saat.')
      Object.assign(error, { statusCode: response.status === 429 ? 429 : 502 })
      throw error
    }
    const payload: unknown = await response.json()
    const candidates = (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates
    const resultText = candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim()
    if (!resultText) throw new Error('AI did not return generated lesson content.')
    return validateGeneratedMateri(extractJson(resultText))
  } catch (error) {
    if (error instanceof Error && 'statusCode' in error) throw error
    const failure = new Error('Materi AI gagal dibuat atau responsnya tidak valid. Coba lagi.')
    Object.assign(failure, { statusCode: controller.signal.aborted ? 504 : 502 })
    throw failure
  } finally {
    clearTimeout(timeout)
  }
}
