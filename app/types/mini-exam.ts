export type MiniExamLevel = 'fundamental' | 'intermediate' | 'advanced'
export type MiniExamStatus = 'upcoming' | 'available' | 'in_progress' | 'completed' | 'overdue'
export type MiniExamOptionId = 'A' | 'B' | 'C' | 'D' | 'E'

export interface MiniExamDomain {
  id: 'bahasa-indonesia' | 'bahasa-inggris' | 'matematika' | 'logika'
  label: string
}

export interface MiniExamMissionSummary {
  missionId: string
  periodKey: string
  level: MiniExamLevel
  domain: string
  periodStart: string
  availableAt: string
  deadlineAt: string
  questionCount: number
  status: MiniExamStatus
  overdueDays: number
  wasOverdue: boolean
  attemptId: string | null
  attemptStatus: 'in_progress' | 'completed' | null
  score: number | null
  answeredCount?: number
  submittedAt?: string | null
  durationSeconds?: number | null
  correctCount?: number | null
  incorrectCount?: number | null
  accuracy?: number | null
  materials?: Array<{
    materialId: string
    title: string
    subCategory: string
    questionCount: number
  }>
}

export interface MiniExamUpcomingPlaceholder {
  status: 'upcoming'
  isDelayed: boolean
  level: MiniExamLevel
  domain: string
  periodStart: string
  availableAt: string
  deadlineAt: string
}
