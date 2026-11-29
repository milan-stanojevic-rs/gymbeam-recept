export const PHASE_ORDER = ['brief', 'research', 'plan', 'produce', 'qa', 'export'] as const
export type PhaseId = (typeof PHASE_ORDER)[number]

export type PhaseStatus = 'pending' | 'queued' | 'running' | 'done' | 'awaiting_approval' | 'failed'

export const PHASE_TITLES: Record<PhaseId, string> = {
  brief: '1. Brif i ulazi',
  research: '2. Analiza brenda',
  plan: '3. Plan sadržaja',
  produce: '4. Izrada objava',
  qa: '5. Provjera kvalitete',
  export: '6. Isporuka',
}

export const isPhaseId = (v: string): v is PhaseId => (PHASE_ORDER as readonly string[]).includes(v)

export const PHASE_DEPS: Record<PhaseId, PhaseId[]> = {
  brief: [],
  research: ['brief'],
  plan: ['research'],
  produce: ['plan'],
  qa: ['produce'],
  export: ['qa'],
}

export const NEEDS_APPROVAL: PhaseId[] = ['plan']
