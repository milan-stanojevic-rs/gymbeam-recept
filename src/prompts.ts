import fs from 'node:fs'
import path from 'node:path'
import { config } from './config'

export function prompt(name: string, vars: Record<string, string | number | undefined> = {}) {
  const raw = fs.readFileSync(path.join(config.promptsDir, `${name}.md`), 'utf8')
  return raw.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const v = vars[key]
    if (v === undefined) throw new Error(`Prompt "${name}" traži varijablu "${key}"`)
    return String(v)
  })
}
