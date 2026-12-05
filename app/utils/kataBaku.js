export function normalizeKataBakuWord(value) {
  return String(value || '').trim().normalize('NFC').replace(/\s+/g, ' ').toLocaleLowerCase('id')
}

export function findKataBakuPairConflict(candidate, existingPairs, excludePairId) {
  const candidateWords = [
    normalizeKataBakuWord(candidate.standardWord),
    ...candidate.wordForms.map(form => normalizeKataBakuWord(form.word)),
  ]
  for (const pair of existingPairs) {
    if (pair.pairId === excludePairId) continue
    let wordForms = pair.wordForms
    if (typeof wordForms === 'string') {
      try {
        wordForms = JSON.parse(wordForms)
      } catch {
        wordForms = []
      }
    }
    if (!Array.isArray(wordForms)) continue
    const existingWords = [
      normalizeKataBakuWord(pair.standardWord),
      ...wordForms.map(form => normalizeKataBakuWord(form?.word)),
    ]
    if (candidateWords.some(word => existingWords.includes(word))) return pair
  }
  return null
}

export function groupKataBakuPairs(pairs, groupSize = 20) {
  const sortedPairs = [...pairs].sort((a, b) =>
    Number(a.sortOrder || 0) - Number(b.sortOrder || 0)
    || String(a.pairId).localeCompare(String(b.pairId)),
  )
  const hasAssignedGroups = sortedPairs.length > 0
    && sortedPairs.every(pair => Number.isInteger(Number(pair.groupNumber)) && Number(pair.groupNumber) > 0)
  const groups = []
  if (hasAssignedGroups) {
    const groupsByNumber = new Map()
    let nextGroupNumber = Math.max(...sortedPairs.map(pair => Number(pair.groupNumber)))
    for (const pair of sortedPairs) {
      let number = Number(pair.groupNumber)
      while (groupsByNumber.get(number)?.pairs.length >= groupSize) number = ++nextGroupNumber
      if (!groupsByNumber.has(number)) groupsByNumber.set(number, { number, pairs: [] })
      groupsByNumber.get(number).pairs.push(pair)
    }
    return [...groupsByNumber.values()].sort((a, b) => a.number - b.number)
  }

  for (let index = 0; index < sortedPairs.length; index += groupSize) {
    groups.push({
      number: groups.length + 1,
      pairs: sortedPairs.slice(index, index + groupSize),
    })
  }
  return groups
}

export function getKataBakuAvailablePairs(pairs) {
  return pairs.filter(pair => pair.wordForms.some(form => form.classification === 'nonstandard'))
}

export function filterKataBakuPairsByMastery(pairs, filter = 'all') {
  const available = getKataBakuAvailablePairs(pairs)
  if (filter === 'mastered') {
    return available.filter(pair => pair.progress?.masteryStatus === 'mastered')
  }
  if (filter === 'unmastered') {
    return available.filter(pair => pair.progress?.masteryStatus !== 'mastered')
  }
  return available
}

export function getKataBakuProgressSummary(pairs) {
  const mastered = pairs.filter(pair => pair.progress?.masteryStatus === 'mastered').length
  const total = pairs.length
  return {
    total,
    mastered,
    unmastered: total - mastered,
    percentage: total ? Math.round((mastered / total) * 100) : 0,
  }
}

export function createKataBakuStudyRound(pairs, random = Math.random) {
  const eligible = getKataBakuAvailablePairs(pairs)
    .map(pair => ({
      pair,
      nonstandardForms: pair.wordForms.filter(form => form.classification === 'nonstandard'),
    }))

  for (let index = eligible.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[eligible[index], eligible[swapIndex]] = [eligible[swapIndex], eligible[index]]
  }

  return eligible.map(({ pair, nonstandardForms }) => {
    const nonstandard = nonstandardForms[Math.floor(random() * nonstandardForms.length)]
    const isStandard = random() < 0.5
    return {
      pairId: pair.pairId,
      frontWord: isStandard ? pair.standardWord : nonstandard.word,
      reverseWord: isStandard ? nonstandard.word : pair.standardWord,
      isStandard,
    }
  })
}

export function isKataBakuAnswerCorrect(question, answer) {
  return (answer === 'O') === question.isStandard
}
