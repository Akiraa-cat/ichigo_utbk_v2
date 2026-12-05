import type { WhiteboardPoint, WhiteboardStroke } from './whiteboard'

export type WhiteboardElement =
  | { type: 'stroke'; id: number; color: string; width: number; points: WhiteboardPoint[]; linear?: boolean; objectId?: string }
  | { type: 'text'; id: string; text: string; x: number; y: number; color: string; size: number; latex?: string }

export interface WhiteboardDocument {
  version: 1
  elements: WhiteboardElement[]
  view: { x: number; y: number; k: number }
  settings: { color: string; penSize: number; eraserSize: number }
}

export interface WhiteboardBoardRecord {
  id: string
  userId: string
  name: string
  document: WhiteboardDocument
  thumbnail: Blob | null
  createdAt: number
  updatedAt: number
}

export function getUniqueWhiteboardName(
  name: string,
  boards: readonly Pick<WhiteboardBoardRecord, 'id' | 'name'>[],
  excludeId?: string,
): string {
  const baseName = name.trim()
  const existingNames = new Set(
    boards
      .filter(board => board.id !== excludeId)
      .map(board => board.name.trim().toLocaleLowerCase()),
  )
  if (!existingNames.has(baseName.toLocaleLowerCase())) return baseName

  let index = 1
  while (existingNames.has(`${baseName} (${index})`.toLocaleLowerCase())) index += 1
  return `${baseName} (${index})`
}

const databaseName = 'ichigo-whiteboard'
const objectStoreName = 'boards'
let databaseRequest: Promise<IDBDatabase> | null = null

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB tidak tersedia pada browser ini.'))
  if (databaseRequest) return databaseRequest
  const pendingDatabase = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(objectStoreName)) {
        const store = database.createObjectStore(objectStoreName, { keyPath: 'id' })
        store.createIndex('userId', 'userId', { unique: false })
        store.createIndex('updatedAt', 'updatedAt', { unique: false })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Database Whiteboard gagal dibuka.'))
    request.onblocked = () => reject(new Error('Database Whiteboard sedang digunakan oleh tab lain.'))
  }).catch((error: unknown) => {
    databaseRequest = null
    throw error
  })
  databaseRequest = pendingDatabase
  return pendingDatabase
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error || new Error('Penyimpanan Whiteboard gagal.'))
    transaction.onabort = () => reject(transaction.error || new Error('Penyimpanan Whiteboard dibatalkan.'))
  })
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Permintaan database Whiteboard gagal.'))
  })
}

export async function listWhiteboardBoards(userId: string): Promise<WhiteboardBoardRecord[]> {
  const database = await openDatabase()
  const transaction = database.transaction(objectStoreName, 'readonly')
  const done = transactionDone(transaction)
  const result = await requestResult(transaction.objectStore(objectStoreName).index('userId').getAll(userId)) as WhiteboardBoardRecord[]
  await done
  return result.sort((left, right) => right.updatedAt - left.updatedAt)
}

export async function getWhiteboardBoard(userId: string, id: string): Promise<WhiteboardBoardRecord | null> {
  const database = await openDatabase()
  const transaction = database.transaction(objectStoreName, 'readonly')
  const done = transactionDone(transaction)
  const result = await requestResult(transaction.objectStore(objectStoreName).get(id)) as WhiteboardBoardRecord | undefined
  await done
  return result?.userId === userId ? result : null
}

export function createWhiteboardBoardSnapshot(board: WhiteboardBoardRecord): WhiteboardBoardRecord {
  return {
    id: board.id,
    userId: board.userId,
    name: board.name,
    document: {
      version: 1,
      elements: board.document.elements.map((element): WhiteboardElement => element.type === 'stroke'
        ? {
            type: 'stroke',
            id: element.id,
            color: element.color,
            width: element.width,
            ...(element.linear ? { linear: true } : {}),
            ...(element.objectId ? { objectId: element.objectId } : {}),
            points: element.points.map(point => ({ x: point.x, y: point.y })),
          }
        : { ...element }),
      view: { x: board.document.view.x, y: board.document.view.y, k: board.document.view.k },
      settings: {
        color: board.document.settings.color,
        penSize: board.document.settings.penSize,
        eraserSize: board.document.settings.eraserSize,
      },
    },
    thumbnail: board.thumbnail,
    createdAt: board.createdAt,
    updatedAt: board.updatedAt,
  }
}

export async function saveWhiteboardBoard(board: WhiteboardBoardRecord): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction(objectStoreName, 'readwrite')
  const done = transactionDone(transaction)
  const snapshot = createWhiteboardBoardSnapshot(board)
  transaction.objectStore(objectStoreName).put(snapshot)
  await done
}

export async function deleteWhiteboardBoard(userId: string, id: string): Promise<void> {
  const existing = await getWhiteboardBoard(userId, id)
  if (!existing) return
  const database = await openDatabase()
  const transaction = database.transaction(objectStoreName, 'readwrite')
  const done = transactionDone(transaction)
  transaction.objectStore(objectStoreName).delete(id)
  await done
}

export function strokesToElements(strokes: readonly WhiteboardStroke[]): WhiteboardElement[] {
  return strokes.map(stroke => ({ type: 'stroke', ...stroke }))
}

export function elementsToStrokes(elements: readonly WhiteboardElement[]): WhiteboardStroke[] {
  return elements
    .filter((element): element is Extract<WhiteboardElement, { type: 'stroke' }> => element.type === 'stroke')
    .map(({ type: _type, ...stroke }) => stroke)
}
