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

interface MateriGenerationOptions {
  description?: string | null
  revision?: { title: string; contentData: unknown; instructions: string }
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
  try {
    return JSON.parse(cleaned)
  } catch (originalError) {
    const repaired = repairJsonStringBackslashes(cleaned)
    if (repaired === cleaned) throw originalError
    return JSON.parse(repaired)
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

export async function generateMateriLesson(
  topic: string,
  { description, revision }: MateriGenerationOptions = {},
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
    'Sesuaikan blok dengan topik. Gunakan hanya jenis blok baru: text, formula, example, steps, practice, table, diagram. right_triangle hanya dipertahankan untuk membaca materi lama; jangan hasilkan jenis blok tersebut.',
    'Tulis semua ekspresi matematika dalam sintaks LaTeX valid: gunakan \\frac untuk pecahan, ^ untuk pangkat, _ untuk indeks, \\sqrt untuk akar, serta bmatrix/vmatrix/aligned untuk matriks, determinan, dan langkah sistem persamaan. Rumus pada blok formula berisi LaTeX tanpa delimiter; persamaan dalam narasi, soal, jawaban, atau langkah WAJIB dibungkus \\(...\\) untuk inline dan \\[...\\] untuk block. Jangan tulis LaTeX mentah tanpa delimiter di teks. Jangan menyalin notasi yang sama dua kali dalam Unicode/plain text dan LaTeX. Pisahkan sistem persamaan dan setiap operasi hitung per langkah atau aligned equation.',
    'Gunakan baris baru yang nyata antarlangkah. Jangan menulis dua karakter backslash+n (\\n) sebagai pemisah baris. Jangan gabungkan langkah bernomor menjadi satu baris panjang; setiap langkah harus menjadi item terpisah.',
    'Untuk materi geometri, koordinat, atau diagram matematis yang terbantu visual, tambahkan blok diagram berisi SVG mandiri dengan viewBox, label kontekstual, dan garis bantu seperlunya. Jangan gunakan gambar eksternal, script, style, event handler, href, foreignObject, atau resource eksternal. Gunakan diagram hanya jika membantu pemahaman.',
    'Aturan pelabelan diagram bangun ruang: gunakan semua nama titik secara konsisten dan urut, setiap titik hanya sekali, setiap label tepat di dekat titiknya, dan jangan menaruh huruf dekoratif/acak. Untuk kubus/balok dengan proyeksi dua persegi, tetapkan ABCD berurutan mengelilingi bidang alas (A sudut depan-kiri bawah, B depan-kanan bawah, C belakang-kanan bawah, D belakang-kiri bawah), lalu EFGH tepat di atas pasangan yang bersesuaian (AE, BF, CG, DH adalah rusuk tegak). Garis tersembunyi dibuat putus-putus. Jangan melabeli hanya beberapa titik atau menukar pasangan sudut. Untuk prisma segitiga gunakan ABC dan DEF dengan rusuk penghubung AD, BE, CF; untuk limas gunakan A sebagai puncak dan B,C,D,... berurutan pada alas. Jelaskan orientasi pada caption bila diperlukan.',
    'Pastikan identitas geometris sesuai: rusuk, diagonal bidang, dan diagonal ruang harus berujung pada titik yang benar. Jangan memberi nama ABH/ABC pada objek jika titik tersebut tidak membentuk bangun yang disebut.',
    'Balas JSON saja dengan bentuk: {"title":"...","intro":"...","objectives":["..."],"verificationNote":"...","blocks":[...]}',
    'Blok text: {"type":"text","heading":"...","body":"..."}.',
    'Blok formula: {"type":"formula","heading":"...","formula":"...","caption":"..."} (caption opsional).',
    'Blok example: {"type":"example","heading":"...","question":"...","solution":"langkah terperinci","answer":"..."}',
    'Blok steps: {"type":"steps","heading":"...","steps":["langkah 1","langkah 2"]}.',
    'Blok practice: {"type":"practice","heading":"...","questions":[{"question":"...","answer":"...","explanation":"..."}]}',
    'Blok table: {"type":"table","heading":"...","headers":["...","..."],"rows":[["...","..."]]}',
    'Untuk diagram segitiga maupun geometri lain, gunakan blok diagram SVG mandiri, bukan blok right_triangle lama.',
    'Blok diagram: {"type":"diagram","heading":"...","svg":"<svg viewBox=\\"0 0 320 200\\">...</svg>","caption":"..."}; caption opsional.',
    'Jika topiknya SPLDV dengan Metode Cramer, urutkan koefisien kolom X lalu Y, tampilkan sistem, determinan D, Dx, Dy, substitusi pecahan, dan kesimpulan. Setiap persamaan atau determinan pada teks harus dibungkus delimiter LaTeX dan langkah panjang dipisah dengan baris baru/item list. Terapkan hanya ketika sesuai dengan topik.',
    'Materi harus memuat contoh beserta pembahasan dan latihan; objectives dan ringkasan boleh berupa blok text.',
    revision
      ? `Revisi hanya untuk draf berikut. Terapkan instruksi tanpa memublikasikan materi.\nTopik: ${topic}\nDeskripsi spesifik: ${description || 'Tidak diberikan.'}\nJudul sekarang: ${revision.title}\nMateri sekarang: ${JSON.stringify(revision.contentData)}\nInstruksi revisi: ${revision.instructions}`
      : `Topik: ${topic}\nDeskripsi spesifik: ${description || 'Tidak diberikan.'}\nGunakan deskripsi tersebut sebagai arahan tambahan untuk menentukan cakupan, tingkat kedalaman, contoh, dan latihan. Jika kosong, buat materi sesuai topik.`,
  ].join('\n')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 45_000)
  try {
    let response: Response | null = null
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        response = await fetch(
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
      } catch (fetchError) {
        if (attempt < 2 && !controller.signal.aborted) {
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
        const providerPayload = await response.json() as {
          error?: { message?: unknown }
        }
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
    try {
      return validateGeneratedMateri(extractJson(resultText))
    } catch (validationError) {
      const detail = validationError instanceof Error ? validationError.message : 'Respons AI tidak valid.'
      const error = new Error(`Respons AI tidak valid: ${detail}`)
      Object.assign(error, { statusCode: 502, aiResponseIssue: detail })
      throw error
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
