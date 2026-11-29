import type { Prices } from '../config'

export interface CallUsage {
  provider: 'anthropic' | 'google' | 'fal'
  kind: 'text' | 'image' | 'video'
  inputTokens?: number
  outputTokens?: number
  units?: number
}

export function costOf(call: CallUsage, prices: Prices) {
  let cost = 0
  if (call.kind === 'text') {
    cost = ((call.inputTokens ?? 0) * prices.anthropicInputPerMTok + (call.outputTokens ?? 0) * prices.anthropicOutputPerMTok) / 1_000_000
  } else if (call.kind === 'image') {
    cost = (call.units ?? 1) * prices.image
  } else if (call.kind === 'video') {
    cost = (call.units ?? 0) * prices.videoPerSecond
  }
  return Math.round(cost * 10000) / 10000
}
