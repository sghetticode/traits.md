interface HeaderProps {
  results?: boolean
}

export function Header({ results = false }: HeaderProps) {
  if (results) {
    return (
      <header
        id="results-header"
        className="mt-6 flex h-fit min-h-18 items-center justify-center rounded-2xl border-b
          border-l border-slate-400/30 bg-slate-600/80 px-6 shadow-sm shadow-slate-900/50 md:max-w-lg"
      >
        <h2 className="text-2xl text-slate-300 font-medium tracking-wider lg:text-[1.625rem]">
          Your Personality Test Results
        </h2>
      </header>
    )
  } else {
    return (
      <header
        id="main-header"
        className="relative mx-10 mt-5 flex h-auto min-h-16 w-auto flex-col gap-1 rounded-[20px]
          border-b border-l border-slate-500/80 bg-slate-600/80 pt-2 pb-1 pl-4 shadow-md
          shadow-slate-900/50 sm:flex-row sm:items-baseline sm:gap-0 lg:mx-8 lg:pt-4 lg:pb-3"
      >
        <h1
          className="text-[2.75rem] text-slate-300 text-center font-medium pr-3
            max-md:flex-1 lg:pr-5 lg:text-6xl"
        >
          TRAITS.md
        </h1>
        <h2 className="text-gray-300 italic tracking-wide max-md:hidden md:text-[1.375rem]
          lg:text-[1.875rem]">
          Let your agent get acquainted with you
        </h2>
      </header>
    )
  }
}
