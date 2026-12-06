import { and, desc, eq, inArray } from 'drizzle-orm'
import { createError, defineEventHandler, getQuery } from 'h3'
import {
  KNOWLEDGE_GRAPH_NODE_BY_ID,
  LEGACY_KNOWLEDGE_GRAPH_NODE_BY_ID,
} from '../../app/data/knowledgeGraph'
import { getDatabase } from '../db'
import { conceptCheckpointAttempts, materiContents } from '../db/schema'
import { requireAuthSession } from '../utils/auth-session'
import {
  parseCheckpointJson,
  validateCheckpointQuestions,
  type CheckpointResponse,
} from '../utils/concept-checkpoint'

const pageSize = 30

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const query = getQuery(event)
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 120).toLocaleLowerCase() : ''
  const source = typeof query.source === 'string' ? query.source : 'all'
  const targetId = typeof query.targetId === 'string' ? query.targetId : 'all'
  const category = typeof query.category === 'string' ? query.category : 'all'
  const difficulty = typeof query.difficulty === 'string' ? query.difficulty : 'all'
  const status = typeof query.status === 'string' ? query.status : 'all'
  const page = Math.max(1, Math.min(100_000, Number.parseInt(String(query.page || '1'), 10) || 1))

  if (!['all', 'knowledge-graph', 'materi'].includes(source)
    || !['all', 'basic', 'utbk', 'hots'].includes(difficulty)
    || !['all', 'answered', 'unanswered', 'correct', 'incorrect'].includes(status)) {
    throw createError({ statusCode: 400, statusMessage: 'Filter perpustakaan soal tidak valid.' })
  }

  const storedAttempts = await getDatabase().select().from(conceptCheckpointAttempts)
    .where(and(
      eq(conceptCheckpointAttempts.userId, session.user.id),
      eq(conceptCheckpointAttempts.status, 'completed'),
    ))
    .orderBy(desc(conceptCheckpointAttempts.createdAt))
  const contentIds = [...new Set(storedAttempts.map(attempt => attempt.contentId).filter((id): id is string => Boolean(id)))]
  const contentRows = contentIds.length
    ? await getDatabase().select({ id: materiContents.contentId, title: materiContents.title })
      .from(materiContents).where(inArray(materiContents.contentId, contentIds))
    : []
  const contentTitles = new Map(contentRows.map(content => [content.id, content.title]))

  const seenQuestionKeys = new Set<string>()
  const questionItems = storedAttempts.flatMap((attempt) => {
    const storedQuestions = parseCheckpointJson(attempt.questions, null)
    const questions = validateCheckpointQuestions(storedQuestions)
    const responses = parseCheckpointJson<CheckpointResponse[]>(attempt.responses, [])
    const responseByQuestion = new Map(responses.map(response => [response.questionId, response]))
    const node = attempt.nodeId
      ? KNOWLEDGE_GRAPH_NODE_BY_ID.get(attempt.nodeId) || LEGACY_KNOWLEDGE_GRAPH_NODE_BY_ID.get(attempt.nodeId)
      : undefined
    const sourceTitle = attempt.nodeId
      ? node?.name || 'Knowledge Graph'
      : contentTitles.get(attempt.contentId || '') || 'Materi'

    return questions.flatMap((question) => {
      const targetId = attempt.nodeId || attempt.contentId || ''
      const questionKey = `${targetId}:${question.question.normalize('NFC').replace(/\s+/g, ' ').trim()}`
      if (seenQuestionKeys.has(questionKey)) return []
      seenQuestionKeys.add(questionKey)
      const response = responseByQuestion.get(question.id)
      const responseStatus = response?.correct === true
        ? 'correct'
        : response?.correct === false
          ? 'incorrect'
          : response ? 'answered' : 'unanswered'
      return {
        questionId: question.id,
        attemptId: attempt.attemptId,
        question: question.question,
        topic: question.topic,
        difficulty: question.difficulty,
        order: question.order,
        createdAt: attempt.createdAt,
        nodeId: attempt.nodeId,
        contentId: attempt.contentId,
        targetId,
        category: node?.category || null,
        attemptStatus: attempt.status,
        source: attempt.provider === 'manual' ? 'manual' : 'ai',
        selectedAnswer: response?.answer || null,
        isCorrect: response?.correct ?? null,
        sourceTitle,
        responseStatus,
      }
    })
  })

  const filtered = questionItems.filter((item) => {
    const sourceMatches = source === 'all'
      || (source === 'knowledge-graph' && Boolean(item.nodeId))
      || (source === 'materi' && Boolean(item.contentId))
    const difficultyMatches = difficulty === 'all' || item.difficulty === difficulty
    const targetMatches = targetId === 'all' || item.targetId === targetId
    const categoryMatches = category === 'all' || item.category === category
    const statusMatches = status === 'all' || item.responseStatus === status
    const searchMatches = !search
      || item.question.toLocaleLowerCase().includes(search)
      || item.topic.toLocaleLowerCase().includes(search)
      || item.sourceTitle.toLocaleLowerCase().includes(search)
    return sourceMatches && targetMatches && categoryMatches && difficultyMatches && statusMatches && searchMatches
  })
  const targets = [...new Map(questionItems.map(item => [
    item.targetId,
    { id: item.targetId, title: item.sourceTitle, type: item.nodeId ? 'knowledge-graph' : 'materi' },
  ])).values()]
  const categories = [...new Set(questionItems.map(item => item.category).filter((value): value is string => Boolean(value)))].sort()
  const offset = (page - 1) * pageSize
  return {
    items: filtered.slice(offset, offset + pageSize),
    total: filtered.length,
    page,
    pageSize,
    targets,
    categories,
  }
})
