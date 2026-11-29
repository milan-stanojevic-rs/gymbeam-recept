export type Child = SNode | string | number | null | undefined | false
export interface SNode {
  type: string
  props: Record<string, unknown>
}
export type Style = Record<string, string | number | undefined>

export const keepUnits = (s: string) => s.replace(/(\d)\s+(?=(g|kg|mg|ml|l|%|€|kcal|x)\b|%|€)/g, '$1\u00A0')

export const stripEmoji = (s: string) => s.replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, '').replace(/\s{2,}/g, ' ').trim()

export function h(type: string, props: (Record<string, unknown> & { style?: Style }) | null, ...children: (Child | Child[])[]): SNode {
  const kids = (children.flat().filter((c) => c !== null && c !== undefined && c !== false) as (SNode | string | number)[]).map((c) => (typeof c === 'string' ? keepUnits(stripEmoji(c)) : c))
  return { type, props: { ...(props ?? {}), children: kids.length === 0 ? undefined : kids.length === 1 ? kids[0] : kids } }
}

export const div = (style: Style, ...children: (Child | Child[])[]) => h('div', { style: { display: 'flex', boxSizing: 'border-box', ...style } }, ...children)

export const arrow = (color: string, size = 36) =>
  h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none' }, h('path', { d: 'M4 12h15M13 5l7 7-7 7', stroke: color, strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' }))

export interface Img {
  uri: string
  width: number
  height: number
}

export const img = (image: Img, style: Style = {}) => h('img', { src: image.uri, width: image.width, height: image.height, style })
