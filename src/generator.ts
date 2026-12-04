import type { Message } from '@huggingface/transformers'
import { factors, factorNames, type FactorResults } from './data/factors'
import { setRange } from './lib/scoring'

export type ProgressHandler = (status: string) => void

type GenerationOptions = {
  do_sample?: boolean
  temperature?: number
  repetition_penalty?: number
  max_new_tokens?: number
  tokenizer_encode_kwargs?: { enable_thinking?: boolean }
}

type WorkerEvent =
  | { type: 'progress'; file: string; percent: number }
  | { type: 'generating'; label: string }
  | { type: 'result'; text: string }
  | { type: 'error'; message: string }

type DescriptionDraft = {
  text: string
  grade: 'pending' | 'pass' | 'fail' | 'error'
  displayed: boolean
}

let draftRun = 0

function saveDrafts(run: number, drafts: DescriptionDraft[]) {
  if (run !== draftRun) return
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const draft = drafts[attempt - 1]
      if (draft) localStorage.setItem(`descDraft${attempt}`, JSON.stringify(draft))
      else localStorage.removeItem(`descDraft${attempt}`)
    }
    localStorage.removeItem('descDraftGrades')
    localStorage.removeItem('descriptionDrafts')
  } catch (err) {
    console.warn('Could not save description drafts:', err)
  }
}

let worker: Worker | null = null
let progressHandler: ProgressHandler | null = null
let pendingResolve: ((text: string) => void) | null = null
let pendingReject: ((err: Error) => void) | null = null

function settle() {
  pendingResolve = null
  pendingReject = null
}

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./generator.worker.ts', import.meta.url), { type: 'module' })

    worker.addEventListener('message', (ev: MessageEvent<WorkerEvent>) => {
      const event = ev.data

      switch (event.type) {
        case 'progress':
          progressHandler?.(`Downloading local model... ${event.percent}%`)
          break
        case 'generating':
          progressHandler?.(event.label)
          break
        case 'result':
          pendingResolve?.(event.text)
          settle()
          break
        case 'error':
          if (pendingReject) {
            pendingReject(new Error(event.message))
            settle()
          } else {
            // Preload failure with no pending request
            console.error('Generator:', event.message)
          }
          break
      }
    })
  }

  return worker
}

// Load Transformers.js model while user takes test
export function preloadGenerator() {
  getWorker().postMessage({ type: 'load' })
}

function getTraitData(results: FactorResults): string {
  return factors
    .map((factor) => {
      const name = factorNames[factor].toLowerCase()
      const pomp = results[factor].pomp
      const range = setRange(pomp).toLowerCase()

      return `Trait: ${name}, Range: ${range}`
    })
    .join('\n')
}

export function traitsJSON(results: FactorResults): string {
  const json = JSON.stringify(
    factors.map((factor, index) => ({
      trait: index + 1,
      name: factorNames[factor],
      pomp: results[factor].pomp,
      range: setRange(results[factor].pomp),
    })),
    null,
    2,
  )

  return json
}

function requestGeneration(
  messages: Message[],
  onProgress: ProgressHandler,
  label: string,
  options?: GenerationOptions,
): Promise<string> {
  return new Promise((resolve, reject) => {
    pendingReject?.(new Error('Superseded by a new generation request'))

    pendingResolve = resolve
    pendingReject = reject
    progressHandler = onProgress

    getWorker().postMessage({ type: 'generate', messages, label, options })
  })
}

const DESC_GEN_RULES =
  '- describe tendencies that reflect the given range of each personality trait\n' +
  '- use relevant adjectives in place of ranges (low end, low, mid range, high, high end)\n' +
  '- write in second person present tense, e.g., you/your\n' +
  '- use a positive yet observational tone\n' +
  '- do not write a conclusion or introduction'

// Generate personality description based on trait test results
export async function generateDescription(
  results: FactorResults,
  onProgress: ProgressHandler,
): Promise<string> {
  const run = ++draftRun
  const drafts: DescriptionDraft[] = []
  saveDrafts(run, drafts)

  const messages: Message[] = [
    {
      // Local model system prompt
      role: 'system',
      content: `Follow each of these rules when generating output:\n\n${DESC_GEN_RULES}`,
    },
    {
      // Prompt for generating a description
      role: 'user',
      content: `Write a personality description based on the following traits. Write one sentence
for each of them without stating the names or ranges of the traits.\n\n${getTraitData(results)}`,
    },
  ]

  onProgress('Preparing local model...')

  for (let attempt = 1; attempt <= 2; attempt++) {
    const label =
      attempt === 1
        ? 'Generating your personality description...'
        : 'Regenerating your personality description...'
    if (attempt === 1) {
      onProgress(label)
      console.log('Generating description...')
    } else {
      onProgress(label)
      console.log('Regenerating description...')
    }

    // Draft description is normalized by replacing post-sentence newlines with a space
    const draft = (await requestGeneration(messages, onProgress, label))
      .trim()
      .replace(/([.!?…]["'”’)\]]*)(?:\s*\n\s*)+/g, '$1 ')
    const record: DescriptionDraft = { text: draft, grade: 'pending', displayed: false }
    drafts.push(record)
    saveDrafts(run, drafts)

    try {
      const passed = await gradeDescription(results, draft, onProgress)
      record.grade = passed ? 'pass' : 'fail'
      record.displayed = passed
      saveDrafts(run, drafts)
      console.log(`Description grade: ${passed ? 'PASS' : 'FAIL'}`)
      if (passed) return draft
    } catch (err) {
      record.grade = 'error'
      record.displayed = true
      saveDrafts(run, drafts)
      console.error(`Grading description failed on attempt ${attempt}/2; returning draft.`, err)
      return draft
    }
  }

  const last = drafts[drafts.length - 1]!
  last.displayed = true
  saveDrafts(run, drafts)
  return last.text
}

function countSentences(draft: string): number {
  const text = draft.trim()
  if (!text) return 0

  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g)

  return sentences?.length ?? 0
}

const GRADING_RUBRIC =
  '- describes tendencies that reflect the given range of each personality trait\n' +
  '- the description does not contain the names or ranges of traits\n' +
  '- written in second person in present tense, e.g., you/your\n' +
  '- the tone is both positive and observational\n' +
  '- does not have a conclusion or introduction'

async function gradeDescription(
  results: FactorResults,
  draft: string,
  onProgress: ProgressHandler,
): Promise<boolean> {
  const tally = countSentences(draft)
  if (tally !== 5) {
    console.log(`Draft length check failed (${tally} sentences)`)
    return false
  } else {
    console.log(`Draft length check passed (${tally} sentences)`)
  }

  const messages: Message[] = [
    {
      // System prompt with grading rubric
      role: 'system',
      content: `Use this as a rubric for grading descriptions:\n\n${GRADING_RUBRIC}`,
    },
    {
      // Prompt for grading description drafts
      role: 'user',
      content: `Grade the quality of this personality description.\n\nDraft:\n\n"${draft}"
\nRespond with "PASS" only if the draft follows every rule in the grading rubric and accurately
reflects the provided results. Otherwise, the output is inaccurate, so respond with "FAIL".
\nTest results:\n\n${getTraitData(results)}\n\nOutput only one word for the resulting grade,
PASS or FAIL.`,
    },
  ]

  const grade = await requestGeneration(messages, onProgress, 'Running accuracy check...', {
    do_sample: false,
    max_new_tokens: 24,
    tokenizer_encode_kwargs: { enable_thinking: false },
  })

  const normalizedGrade = grade
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .at(-1)
    ?.toUpperCase()
    .replace(/[^A-Z]/g, '')

  if (normalizedGrade === 'PASS') return true
  if (normalizedGrade === 'FAIL') return false

  // Fail closed default
  return false
}
