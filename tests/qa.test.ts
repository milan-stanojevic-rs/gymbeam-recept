import { describe, expect, it } from 'vitest'
import { mergeReviews } from '../src/pipeline/phases/qa'
import type { PostReview } from '../src/schemas'

const review = (s: number, fail: boolean): PostReview => ({
  scores: { brandConsistency: s, productFidelity: s, legibility: s, goalFit: s, language: s },
  issues: fail ? [{ severity: 'fail', detail: 'problem' }] : [{ severity: 'warn', detail: 'sitnica' }],
  suggestions: ['prijedlog'],
})

describe('spajanje recenzija', () => {
  it('uprosječuje ocjene na pola boda', () => {
    expect(mergeReviews([review(4, false), review(3, false)]).scores.goalFit).toBe(3.5)
  })

  it('fail ostaje samo ako ga prijave svi recenzenti', () => {
    expect(mergeReviews([review(4, true), review(4, false)]).issues.some((i) => i.severity === 'fail')).toBe(false)
    expect(mergeReviews([review(2, true), review(2, true)]).issues.filter((i) => i.severity === 'fail')).toHaveLength(2)
  })

  it('jedna recenzija prolazi nepromijenjena', () => {
    const r = review(5, true)
    expect(mergeReviews([r])).toBe(r)
  })
})
