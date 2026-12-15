import type { Message } from '@huggingface/transformers'
import { factors, factorNames, type FactorResults } from './data/factors'
import { setRange } from './lib/scoring'

export type ProgressHandler = (status: string) => void

export type GeneratorOptions = {
  do_sample?: boolean
  temperature?: number
  top_k?: number
  repetition_penalty?: number
  max_new_tokens?: number
  tokenizer_encode_kwargs?: { enable_thinking?: boolean }
}

export type WorkerEvent =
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
  options?: GeneratorOptions,
): Promise<string> {
  return new Promise((resolve, reject) => {
    pendingReject?.(new Error('Superseded by a new generation request'))

    pendingResolve = resolve
    pendingReject = reject
    progressHandler = onProgress

    getWorker().postMessage({ type: 'generate', messages, label, options })
  })
}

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
      content: 'Your role is to write a personality description. View each trait as a continuous ' +
        'dimension, rather than a binary. Describe tendencies that closely reflect each trait\'s ' +
        'range without stating the name of the trait. Use adjectives in place of range labels ' +
        'when representing the intensity of a trait. Write in second person present tense with ' +
        'an unbiased and observational tone.'
    },
    {
      // Prompt for generating a description
      role: 'user',
      content: 'Write a personality description based on the following results. The description ' +
      'consists of five sentences, one for each trait.' + '\n\nTraits:\n\n' + getTraitData(results)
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
    const rawDraft = await requestGeneration(messages, onProgress, label)
    const draft = stripThinking(rawDraft)
      .trim()
      .replace(/([.!?…]["'”’)\]]*)(?:\s*\n\s*)+/g, '$1 ')
    // An empty draft counts as a failed attempt, so the loop regenerates instead of giving up
    if (!draft) {
      drafts.push({ text: '', grade: 'fail', displayed: false })
      saveDrafts(run, drafts)
      console.log(`Draft was empty on attempt ${attempt}/2`)
      continue
    }
    const record: DescriptionDraft = { text: draft, grade: 'pending', displayed: false }
    drafts.push(record)
    saveDrafts(run, drafts)

    try {
      const passed = await gradeDescription(results, draft, onProgress)
      record.grade = passed ? 'pass' : 'fail'
      record.displayed = passed
      saveDrafts(run, drafts)
      console.log(`Description grade: ${passed ? ' PASS' : ' FAIL'}`)
      if (passed) return draft
    } catch (err) {
      record.grade = 'error'
      record.displayed = true
      saveDrafts(run, drafts)
      console.error(`Grading description failed on attempt ${attempt}/2; returning draft.`, err)
      return draft
    }
  }

  // Fall back to the latest non-empty draft; throw only when every attempt came back empty
  const last = drafts.findLast((d) => d.text)
  if (!last) throw new Error('Model returned an empty description')
  last.displayed = true
  saveDrafts(run, drafts)
  return last.text
}

function stripThinking(text: string): string {
  const close = text.lastIndexOf('</think>')
  const answer = close === -1 ? text : text.slice(close + '</think>'.length)
  const open = answer.indexOf('<think>')
  return open === -1 ? answer : answer.slice(0, open)
}

function countSentences(draft: string): number {
  const text = draft.trim()
  if (!text) return 0

  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g)

  return sentences?.length ?? 0
}

// Find occurrences of range labels in description
function findRangeLabels(draft: string): string[] {
  // Regex to find low end, low-end, high end, high-end
  return draft.match(/\b(?:low|high)[\s-]end\b/gi) ?? []
}

const GRADING_RUBRIC =
  '- accurately describes tendencies associated with the range of each personality trait\n' +
  '- uses adjectives to represent trait ranges (low, mid range, high)\n' +
  '- description is written in second person present tense, e.g., you/your\n' +
  '- avoids stating the names of traits in the description\n' +
  '- the tone is both unbiased and observational'

async function gradeDescription(
  results: FactorResults,
  draft: string,
  onProgress: ProgressHandler,
): Promise<boolean> {
  const tally = countSentences(draft)
  if (tally !== 5) {
    console.log(`Draft length grade: FAIL (${tally} sentences)`)
    return false
  } else {
    console.log('Draft length grade: PASS')
  }

  const labels = findRangeLabels(draft)
  if (labels.length > 0) {
    console.log(`Range labels grade: FAIL (${labels.join(', ')})`)
    return false
  } else {
    console.log('Range labels grade: PASS')
  }

  const messages: Message[] = [
    {
      // System prompt with grading rubric
      role: 'system',
      content: 'Your role is to grade a personality description against the provided rubric and ' +
        'trait results.' + '\n\nRubric:\n\n' + GRADING_RUBRIC + '\n\nTraits:\n\n' +
        getTraitData(results)
    },
    {
      // Prompt for grading description drafts
      role: 'user',
      content: 'Grade the following personality description.' + '\n\nDraft:\n\n' + draft + '\n\n' +
        'If the draft follows every rule in the rubric, reply with PASS. Otherwise, reply with ' +
        'FAIL. Only respond with one word for the grade: PASS or FAIL.'
    },
  ]

  const grade = await requestGeneration(messages, onProgress, 'Running accuracy check...', {
    do_sample: false,
    max_new_tokens: 16,
    tokenizer_encode_kwargs: { enable_thinking: false },
  })

  return parseFinal(grade)
}

function parseFinal(grade: string): boolean {
  const answer = stripThinking(grade)
  const verdicts = new Set(
    Array.from(answer.matchAll(/\b(PASS|FAIL)\b/gi), (match) => match[1]!.toUpperCase()),
  )

  // Fails closed when the reply has no verdict or names both, so ambiguous grades never pass
  if (verdicts.size === 1) return verdicts.has('PASS')
  console.log(`gradeDescription() returned no valid output: ${JSON.stringify(grade)}`)
  return false
}
