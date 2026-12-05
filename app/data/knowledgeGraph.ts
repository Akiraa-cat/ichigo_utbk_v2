export type KnowledgeProgressStatus = 'not_started' | 'in_progress' | 'completed' | null

export interface KnowledgeGraphNode {
  id: string
  name: string
  description: string
  parentId: string | null
  categoryId: string | null
  level: number
  childIds: string[]
  relatedIds: string[]
  linkedMaterialId: string | null
  progressStatus: KnowledgeProgressStatus
}

interface KnowledgeGraphSeed {
  id: string
  name: string
  description: string
  parentId: string | null
  relatedIds?: string[]
}

const seeds: KnowledgeGraphSeed[] = [
  { id: 'ichigo', name: 'ICHIGO', description: 'Peta eksplorasi pengetahuan UTBK. Topik yang ditampilkan merupakan contoh untuk membantu memahami hubungan konsep, bukan silabus resmi.', parentId: null },

  { id: 'fundamental', name: 'Fundamental', description: 'Contoh fondasi konsep yang dapat digunakan untuk memahami topik kuantitatif.', parentId: 'ichigo' },
  { id: 'penalaran-umum', name: 'Penalaran Umum', description: 'Contoh konsep untuk mengeksplorasi penalaran logis dan analitik.', parentId: 'ichigo' },
  { id: 'pengetahuan-pemahaman-umum', name: 'Pengetahuan dan Pemahaman Umum', description: 'Contoh topik wawasan umum dan pemahaman makna dalam konteks.', parentId: 'ichigo' },
  { id: 'pemahaman-bacaan-menulis', name: 'Pemahaman Bacaan dan Menulis', description: 'Contoh konsep untuk memahami bacaan dan menyusun tulisan.', parentId: 'ichigo' },
  { id: 'pengetahuan-kuantitatif', name: 'Pengetahuan Kuantitatif', description: 'Contoh konsep kuantitatif, perbandingan, dan pengolahan data.', parentId: 'ichigo' },
  { id: 'literasi-bahasa-indonesia', name: 'Literasi Bahasa Indonesia', description: 'Contoh konsep untuk menelaah teks berbahasa Indonesia.', parentId: 'ichigo' },
  { id: 'literasi-bahasa-inggris', name: 'Literasi Bahasa Inggris', description: 'Contoh konsep membaca dan kosakata bahasa Inggris.', parentId: 'ichigo' },
  { id: 'penalaran-matematika', name: 'Penalaran Matematika', description: 'Contoh penerapan konsep matematika pada penalaran dan masalah.', parentId: 'ichigo' },

  { id: 'fundamental-operasi-bilangan', name: 'Operasi Bilangan', description: 'Contoh fondasi operasi bilangan.', parentId: 'fundamental' },
  { id: 'fundamental-aljabar', name: 'Aljabar Dasar', description: 'Contoh representasi dan relasi aljabar.', parentId: 'fundamental' },
  { id: 'fundamental-pecahan', name: 'Pecahan', description: 'Contoh representasi bagian dari keseluruhan.', parentId: 'fundamental-operasi-bilangan', relatedIds: ['pk-perbandingan'] },
  { id: 'fundamental-operasi-pecahan', name: 'Operasi Pecahan', description: 'Contoh operasi pada bilangan pecahan.', parentId: 'fundamental-pecahan' },
  { id: 'fundamental-persen-rasio', name: 'Persen dan Rasio', description: 'Contoh cara menyatakan bagian dan perbandingan.', parentId: 'fundamental-operasi-bilangan', relatedIds: ['pk-perbandingan'] },
  { id: 'fundamental-bentuk-aljabar', name: 'Bentuk Aljabar', description: 'Contoh penggunaan simbol untuk mewakili nilai.', parentId: 'fundamental-aljabar' },
  { id: 'fundamental-persamaan-linear', name: 'Persamaan Linear', description: 'Contoh hubungan linear dengan satu atau lebih nilai yang belum diketahui.', parentId: 'fundamental-aljabar', relatedIds: ['pm-persamaan-linear', 'pm-fungsi-linear'] },

  { id: 'pu-logis', name: 'Penalaran Logis', description: 'Contoh pengujian hubungan premis dan kesimpulan.', parentId: 'penalaran-umum' },
  { id: 'pu-analitik', name: 'Penalaran Analitik', description: 'Contoh penyusunan informasi dan penarikan kesimpulan.', parentId: 'penalaran-umum' },
  { id: 'pu-silogisme', name: 'Silogisme', description: 'Contoh penarikan kesimpulan dari beberapa premis.', parentId: 'pu-logis', relatedIds: ['lbi-struktur-argumen'] },
  { id: 'pu-pola-urutan', name: 'Pola dan Urutan', description: 'Contoh pengenalan pola dalam susunan informasi.', parentId: 'pu-analitik' },

  { id: 'ppu-konteks', name: 'Konteks Pengetahuan', description: 'Contoh topik pengetahuan umum untuk dieksplorasi lebih lanjut.', parentId: 'pengetahuan-pemahaman-umum' },
  { id: 'ppu-kosakata', name: 'Kosakata dan Makna Kata', description: 'Contoh pemaknaan kata berdasarkan konteks.', parentId: 'pengetahuan-pemahaman-umum' },
  { id: 'ppu-makna-kata', name: 'Makna Kata', description: 'Contoh membandingkan makna dan penggunaan kata.', parentId: 'ppu-kosakata' },

  { id: 'pbm-struktur-bacaan', name: 'Struktur Bacaan', description: 'Contoh cara menemukan susunan gagasan dalam teks.', parentId: 'pemahaman-bacaan-menulis' },
  { id: 'pbm-kaidah-menulis', name: 'Kaidah Menulis', description: 'Contoh penyusunan kalimat yang jelas dan padu.', parentId: 'pemahaman-bacaan-menulis' },
  { id: 'pbm-gagasan-utama', name: 'Gagasan Utama', description: 'Contoh identifikasi gagasan yang menjadi fokus bacaan.', parentId: 'pbm-struktur-bacaan', relatedIds: ['lbe-main-idea'] },
  { id: 'pbm-kalimat-efektif', name: 'Kalimat Efektif', description: 'Contoh penyampaian gagasan secara ringkas dan jelas.', parentId: 'pbm-kaidah-menulis' },

  { id: 'pk-aritmetika', name: 'Aritmetika', description: 'Contoh hubungan bilangan dalam situasi kuantitatif.', parentId: 'pengetahuan-kuantitatif' },
  { id: 'pk-statistika', name: 'Statistika', description: 'Contoh ringkasan dan interpretasi data.', parentId: 'pengetahuan-kuantitatif' },
  { id: 'pk-perbandingan', name: 'Perbandingan', description: 'Contoh membandingkan besaran atau nilai.', parentId: 'pk-aritmetika', relatedIds: ['fundamental-pecahan', 'fundamental-persen-rasio'] },
  { id: 'pk-rata-rata', name: 'Rata-rata', description: 'Contoh ukuran pemusatan data.', parentId: 'pk-statistika', relatedIds: ['pm-rata-rata'] },

  { id: 'lbi-analisis-teks', name: 'Analisis Teks', description: 'Contoh penelaahan isi dan tujuan teks.', parentId: 'literasi-bahasa-indonesia' },
  { id: 'lbi-argumentasi', name: 'Teks Argumentasi', description: 'Contoh teks yang menyampaikan pendapat beserta alasan.', parentId: 'literasi-bahasa-indonesia' },
  { id: 'lbi-struktur-argumen', name: 'Struktur Argumen', description: 'Contoh hubungan antara klaim, alasan, dan kesimpulan.', parentId: 'lbi-argumentasi', relatedIds: ['pu-silogisme'] },

  { id: 'lbe-reading', name: 'Reading', description: 'Contoh keterampilan memahami teks berbahasa Inggris.', parentId: 'literasi-bahasa-inggris' },
  { id: 'lbe-vocabulary', name: 'Vocabulary', description: 'Contoh pemahaman kosakata dalam konteks bahasa Inggris.', parentId: 'literasi-bahasa-inggris' },
  { id: 'lbe-main-idea', name: 'Main Idea', description: 'Contoh menemukan gagasan utama dalam bacaan.', parentId: 'lbe-reading', relatedIds: ['pbm-gagasan-utama'] },
  { id: 'lbe-context-clues', name: 'Context Clues', description: 'Contoh petunjuk konteks untuk memahami kosakata.', parentId: 'lbe-vocabulary' },

  { id: 'pm-aljabar', name: 'Aljabar', description: 'Contoh penggunaan simbol dan relasi matematika.', parentId: 'penalaran-matematika' },
  { id: 'pm-geometri', name: 'Geometri', description: 'Contoh hubungan bentuk, ukuran, dan ruang.', parentId: 'penalaran-matematika' },
  { id: 'pm-statistika', name: 'Statistika', description: 'Contoh penggunaan konsep statistik dalam penalaran matematika.', parentId: 'penalaran-matematika' },
  { id: 'pm-persamaan-linear', name: 'Persamaan Linear', description: 'Contoh model linear untuk merepresentasikan hubungan nilai.', parentId: 'pm-aljabar', relatedIds: ['fundamental-persamaan-linear'] },
  { id: 'pm-fungsi-linear', name: 'Fungsi Linear', description: 'Contoh relasi input dan output dengan pola linear.', parentId: 'pm-aljabar', relatedIds: ['fundamental-persamaan-linear'] },
  { id: 'pm-bangun-datar', name: 'Bangun Datar', description: 'Contoh bentuk geometri dua dimensi.', parentId: 'pm-geometri' },
  { id: 'pm-pythagoras', name: 'Teorema Pythagoras', description: 'Contoh hubungan panjang sisi pada segitiga siku-siku.', parentId: 'pm-bangun-datar' },
  { id: 'pm-segitiga-siku-siku', name: 'Segitiga Siku-Siku', description: 'Contoh segitiga dengan satu sudut siku-siku.', parentId: 'pm-pythagoras' },
  { id: 'pm-sisi-miring', name: 'Sisi Miring', description: 'Contoh sisi di hadapan sudut siku-siku.', parentId: 'pm-segitiga-siku-siku' },
  { id: 'pm-rata-rata', name: 'Rata-rata', description: 'Contoh ukuran pemusatan dalam konteks matematika.', parentId: 'pm-statistika', relatedIds: ['pk-rata-rata'] },
]

const seedById = new Map(seeds.map(node => [node.id, node]))

function findCategoryId(node: KnowledgeGraphSeed): string | null {
  let current = node
  while (current.parentId) {
    if (current.parentId === 'ichigo') return current.id
    const parent = seedById.get(current.parentId)
    if (!parent) return null
    current = parent
  }
  return null
}

function findLevel(node: KnowledgeGraphSeed): number {
  if (!node.parentId) return 0
  const parent = seedById.get(node.parentId)
  return parent ? findLevel(parent) + 1 : 0
}

export const KNOWLEDGE_GRAPH_NODES: KnowledgeGraphNode[] = seeds.map(node => ({
  ...node,
  categoryId: node.id === 'ichigo' ? null : findCategoryId(node),
  level: findLevel(node),
  childIds: seeds.filter(candidate => candidate.parentId === node.id).map(child => child.id),
  relatedIds: node.relatedIds || [],
  linkedMaterialId: null,
  progressStatus: null,
}))

export const KNOWLEDGE_GRAPH_BY_ID = new Map(
  KNOWLEDGE_GRAPH_NODES.map(node => [node.id, node]),
)
