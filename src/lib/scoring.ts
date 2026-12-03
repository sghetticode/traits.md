import { factors, type Factor, type FactorResults } from '@/data/factors'
import { items as allItems, type Item } from '@/data/items'
import type { Rating } from '@/data/ratings'

export type Answers = Record<number, Rating>

// IPIP plus key item scores
const plusScores: Record<Rating, number> = {
  'way off': 1,
  inaccurate: 2,
  neither: 3,
  accurate: 4,
  'spot on': 5,
}

// IPIP minus key item scores
const minusScores: Record<Rating, number> = {
  'way off': 5,
  inaccurate: 4,
  neither: 3,
  accurate: 2,
  'spot on': 1,
}

// Calculate total, average, and POMP for each factor
export function gradeTest(answers: Answers, items: Item[] = allItems): FactorResults {
  const itemsById = new Map(items.map((item) => [item.id, item]))

  const totals = {} as Record<Factor, number>
  for (const factor of factors) totals[factor] = 0

  for (const [id, rating] of Object.entries(answers)) {
    const item = itemsById.get(Number(id))
    if (item === undefined) continue

    const scoreMap = item.sign === '+' ? plusScores : minusScores
    totals[item.factor] += scoreMap[rating]
  }

  // Populate results obj with test results
  const results = {} as FactorResults

  // Scores for each of the five factors
  for (const factor of factors) {
    const total = totals[factor]
    results[factor] = { total, average: total / 10, pomp: 2.5 * (total - 10) }
  }

  return results
}

// Normalize raw percentages to 2.5% steps
function snapPercentage(pomp: number): number {
  const units = Math.round(pomp / 2.5)
  return units * 2.5
}

// Format as whole percentages otherwise one decimal
export function formatPercentage(pomp: number): string {
  const value = snapPercentage(pomp)
  const displayFormat = Math.round(value * 100)
  if (displayFormat % 100 === 0) return `${displayFormat / 100}%`
  return `${(displayFormat / 100).toFixed(1)}%`
}

// Ranges for factor POMP scores
export type Range = 'low end' | 'low' | 'mid range' | 'high' | 'high end'

export function setRange(pomp: number): Range {
  const pompScore = snapPercentage(pomp)
  if (pompScore < 12.5) return 'low end'
  if (pompScore < 37.5) return 'low'
  if (pompScore < 62.5) return 'mid range'
  if (pompScore < 87.5) return 'high'
  return 'high end'
}

export function itemsRated(answers: Answers): number {
  return Object.keys(answers).length
}

// Block incomplete submissions until all items have ratings
export function isComplete(answers: Answers): boolean {
  return itemsRated(answers) === allItems.length
}
