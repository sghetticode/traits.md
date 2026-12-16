export function IntroCard() {
  return (
    <div
      id="intro-card"
      className="relative flex flex-col rounded-2xl bg-slate-500/75 shadow-sm shadow-slate-800/50
        md:max-lg:mx-auto md:max-lg:w-9/10 lg:col-start-2 lg:row-start-1 lg:rounded-b-md"
    >
      <p
        className="px-5 py-4 text-justify text-[1.25rem] leading-tight font-light tracking-tight
          lg:text-[1.375rem]"
      >
        <span className="font-normal">Traits</span> help your agent adapt to you, by using test
        results to generate a description of your personality. Read about how it works below or
        take the trait test to get started now!
      </p>
    </div>
  )
}
