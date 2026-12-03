import type { FactorResults } from '@/data/factors'
import { readResults } from '@/lib/storage'

/* regenDesc() reruns text generation using the current test results.
 * localStorage gets updated and the new description is displayed. */

declare global {
  interface Window {
    regenDesc?: () => Promise<string>
  }
}

export interface DevConsoleDeps {
  generate: (results: FactorResults) => Promise<string>
  describe: (results: FactorResults, description: string | null) => void
}

// Returns a cleanup that removes the helpers
export function installDevConsole(get: () => DevConsoleDeps): () => void {
  window.regenDesc = async () => {
    const results = readResults()
    if (!results) throw new Error('regenDesc: no valid testResults in localStorage')

    try {
      const description = await get().generate(results)
      get().describe(results, description)
      return description
    } catch (err) {
      console.error('regenDesc: generation failed', err)
      throw err
    }
  }

  return () => {
    delete window.regenDesc
  }
}
