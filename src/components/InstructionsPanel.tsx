import { Button } from '@/components/ui/button'

interface InstructionsPanelProps {
  started: boolean
  onStart: () => void
}

export function InstructionsPanel({ started, onStart }: InstructionsPanelProps) {
  return (
    <div className="grid h-full min-h-140 place-content-center place-items-center gap-5 text-center">
      <h3 className="text-3xl font-medium text-slate-600 lg:text-[2.125rem] xl:text-4xl">
        Instructions
      </h3>
      <p
        className="max-w-4/5 text-justify text-xl leading-normal text-slate-600 lg:text-[1.375rem]
          xl:text-2xl"
      >
        The test takes about 6 minutes to finish when you take your time. Rate each statement as
        either
        <span className="font-medium"> way off</span>,
        <span className="font-medium"> inaccurate</span>,
        <span className="font-medium"> neither</span>,<span className="font-medium"> accurate</span>
        , or
        <span className="font-medium"> spot on</span>. For it to accurately assess your personality,
        respond as you usually see yourself
        <span className="italic">, not how you think you should be.</span>
      </p>
      {!started && (
        <Button
          id="start-btn"
          type="button"
          onClick={onStart}
          aria-label="Start test"
          variant="ghost"
          className="h-12 rounded-lg border-none bg-slate-500/80 p-3 text-lg font-normal
            shadow-none cursor-pointer hover:bg-slate-600/80"
        >
          Start test
        </Button>
      )}
    </div>
  )
}
