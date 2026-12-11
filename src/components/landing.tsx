import {
  ArrowRight,
  Bot,
  Check,
  Cloud,
  Database,
  FileCode2,
  Flame,
  ListChecks,
  Loader2,
  Play,
  Rocket,
  Server,
  ShieldCheck,
  Upload,
} from "lucide-react"
import Link from "next/link"
import type { CSSProperties, ReactNode } from "react"
import { OreMark } from "@/components/ore-mark"
import { ProjectGrid } from "@/components/project-grid"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { Run } from "@/lib/types"

const delay = (s: number): CSSProperties => ({ animationDelay: `${s}s` })

/** What signed-out visitors see at /: what Ore does, sign-in, and recent projects. */
export function Landing({ runs }: { runs: Run[] }) {
  return (
    <div className="relative flex flex-1 flex-col overflow-x-clip">
      <header className="bg-background/70 sticky top-0 z-20 border-b border-transparent backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <OreMark />
          <nav className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="hidden sm:inline-flex"
              render={<a href="#gate" />}
              nativeButton={false}
            >
              The gate
            </Button>
            {runs.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                className="hidden sm:inline-flex"
                render={<a href="#projects" />}
                nativeButton={false}
              >
                Projects
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" render={<Link href="/login" />} nativeButton={false}>
              Sign in
            </Button>
            <Button size="sm" render={<Link href="/login?mode=signup" />} nativeButton={false}>
              Sign up
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        <Hero hasRuns={runs.length > 0} />
        <AttackSection />
        <HowItWorks />
        <UnderTheHood />
        {runs.length > 0 ? (
          <section id="projects" className="mx-auto w-full max-w-6xl scroll-mt-20 px-6 pb-28">
            <SectionLabel>Built with Ore</SectionLabel>
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <h2 className="text-3xl font-semibold tracking-tight">Watch a real build</h2>
              <p className="text-muted-foreground text-sm">
                Open one to see its timeline, live preview and gate results.
              </p>
            </div>
            <ProjectGrid runs={runs} />
          </section>
        ) : null}
        <FinalCta />
      </main>

      <footer className="text-muted-foreground border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6 text-xs">
          <OreMark className="text-foreground text-sm" />
          <span>Built with Next.js, Supabase, Claude Code and Cua for Supabase Builder Day 2026.</span>
        </div>
      </footer>
    </div>
  )
}

function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground mb-3 font-mono text-xs tracking-widest uppercase">{children}</p>
}

/* ------------------------------------------------------------------ hero */

function Hero({ hasRuns }: { hasRuns: boolean }) {
  return (
    <section className="relative isolate px-6 pt-20 pb-24 sm:pt-28">
      {/* Grid lines that fade out from the center, plus a soft glow. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_70%_60%_at_50%_0%,black,transparent)] bg-[linear-gradient(to_right,color-mix(in_oklab,var(--foreground)_7%,transparent)_1px,transparent_1px),linear-gradient(to_bottom,color-mix(in_oklab,var(--foreground)_7%,transparent)_1px,transparent_1px)] bg-[size:56px_56px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[640px] bg-[radial-gradient(ellipse_50%_40%_at_50%_0%,color-mix(in_oklab,var(--color-emerald-500)_18%,transparent),transparent)]"
      />

      <div className="mx-auto flex max-w-4xl flex-col items-center text-center">
        <Badge variant="outline" className="ore-in bg-background/60 mb-6 gap-1.5 rounded-full px-3 py-1 backdrop-blur">
          <ShieldCheck className="size-3.5 text-emerald-500" />
          Every app is attacked before it ships
        </Badge>
        <h1 className="ore-in text-5xl font-semibold tracking-tight text-balance sm:text-7xl" style={delay(0.05)}>
          Describe an app.
          <span className="from-foreground to-foreground/45 block bg-gradient-to-b bg-clip-text pb-2 text-transparent">
            Ore tries to break it.
          </span>
        </h1>
        <p className="ore-in text-muted-foreground mt-6 max-w-2xl text-lg text-balance" style={delay(0.12)}>
          Ore builds your app in its own VM with its own Supabase backend while you watch, then signs up two users and
          attacks one from the other. It ships to Vercel only if every attack fails.
        </p>
        <div className="ore-in mt-9 flex flex-wrap justify-center gap-3" style={delay(0.18)}>
          <Button size="lg" className="h-11 px-5" render={<Link href="/login?mode=signup" />} nativeButton={false}>
            Start building
            <ArrowRight data-icon="inline-end" />
          </Button>
          {hasRuns ? (
            <Button
              size="lg"
              variant="outline"
              className="bg-background/60 h-11 px-5"
              render={<a href="#projects" />}
              nativeButton={false}
            >
              Watch a build
            </Button>
          ) : null}
        </div>
      </div>

      <ProductShot />
    </section>
  )
}

const TIMELINE = [
  { icon: ListChecks, text: "Planned 4 steps" },
  { icon: Database, text: "Created habits, with RLS" },
  { icon: Database, text: "Created check_ins, with RLS" },
  { icon: FileCode2, text: "Wrote src/app/page.tsx" },
  { icon: Upload, text: "Pushed 2 migrations" },
  { icon: Play, text: "Dev server ready" },
]

const GATE = ["Production build", "Sign-up works", "Cross-user attack", "Security Advisor"]

/** A miniature of Ore's run page that plays one build. */
function ProductShot() {
  const step = 0.45
  const t0 = 0.6
  const gateStart = t0 + TIMELINE.length * step + 0.2
  return (
    <div className="ore-in relative isolate mx-auto mt-16 max-w-5xl" style={delay(0.3)}>
      <div
        aria-hidden
        className="absolute -inset-x-10 -top-10 -bottom-4 -z-10 rounded-[3rem] bg-[radial-gradient(ellipse_at_center,color-mix(in_oklab,var(--color-emerald-500)_12%,transparent),transparent_70%)] blur-2xl"
      />
      <div className="bg-card/80 overflow-hidden rounded-xl border shadow-2xl backdrop-blur">
        <div className="flex h-9 items-center gap-1.5 border-b px-3.5">
          <span className="size-2.5 rounded-full bg-red-500/70" />
          <span className="size-2.5 rounded-full bg-amber-500/70" />
          <span className="size-2.5 rounded-full bg-emerald-500/70" />
          <span className="text-muted-foreground flex-1 text-center font-mono text-xs">ore · habit tracker</span>
          <span className="w-10" />
        </div>

        <div className="grid text-left md:grid-cols-[230px_1fr_230px]">
          {/* Timeline */}
          <div className="border-b p-3 md:border-r md:border-b-0">
            <div className="bg-muted/60 mb-3 rounded-lg px-3 py-2 text-xs leading-relaxed">
              A habit tracker with daily check-ins and a streak counter
            </div>
            <ul className="flex flex-col gap-1">
              {TIMELINE.map((item, i) => (
                <li
                  key={item.text}
                  className="ore-in flex items-center gap-2 rounded-md px-2 py-1.5 text-xs"
                  style={delay(t0 + i * step)}
                >
                  <item.icon className="text-muted-foreground size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{item.text}</span>
                  <Check className="size-3 shrink-0 text-emerald-500" />
                </li>
              ))}
            </ul>
          </div>

          {/* Preview */}
          <div className="bg-muted/20 hidden items-center justify-center p-6 md:flex">
            <div className="w-full max-w-xs rounded-xl bg-white p-4 text-neutral-900 shadow-lg">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-semibold">Today</span>
                <span className="flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-medium text-orange-600">
                  <Flame className="size-3" />
                  12-day streak
                </span>
              </div>
              {[
                ["Drink water", true],
                ["Read 20 pages", true],
                ["Stretch", false],
                ["Walk 8k steps", false],
              ].map(([label, done], i) => (
                <div
                  key={String(label)}
                  className="ore-in flex items-center gap-2.5 border-t border-neutral-100 py-2 text-[13px]"
                  style={delay(t0 + 3 * step + i * 0.15)}
                >
                  <span
                    className={cn(
                      "flex size-4 items-center justify-center rounded-full border",
                      done ? "border-emerald-500 bg-emerald-500 text-white" : "border-neutral-300",
                    )}
                  >
                    {done ? <Check className="size-2.5" /> : null}
                  </span>
                  <span className={done ? "text-neutral-400 line-through" : ""}>{label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Ship gate */}
          <div className="flex flex-col p-3 md:border-l">
            <div className="mb-2 flex items-center gap-1.5 px-1 text-xs font-medium">
              <ShieldCheck className="size-3.5" />
              Ship gate
            </div>
            <ul className="flex flex-col gap-1">
              {GATE.map((label, i) => {
                const at = gateStart + i * 0.6
                return (
                  <li key={label} className="flex items-center gap-2 rounded-md px-1 py-1.5 text-xs">
                    <span className="relative size-4 shrink-0">
                      {/* Two elements: the spin and the fade-out are separate animations. */}
                      <span className="ore-out absolute inset-0" style={delay(at)}>
                        <Loader2 className="text-muted-foreground size-4 animate-spin" />
                      </span>
                      <span
                        className="ore-in absolute inset-0 flex items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500"
                        style={delay(at)}
                      >
                        <Check className="size-3" />
                      </span>
                    </span>
                    {label}
                  </li>
                )
              })}
            </ul>
            <div className="relative mt-auto pt-4">
              <div className="bg-muted text-muted-foreground flex h-8 items-center justify-center gap-1.5 rounded-md text-xs">
                <Rocket className="size-3.5" />
                Deploy
              </div>
              <div
                className="ore-in bg-primary text-primary-foreground absolute inset-x-0 bottom-0 flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-medium"
                style={delay(gateStart + GATE.length * 0.6)}
              >
                <Rocket className="size-3.5" />
                Deploy to Vercel
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- attack */

const ATTACK = [
  { who: "user B", action: "read", target: "A's habits", result: "0 rows" },
  { who: "user B", action: "update", target: "A's habits", result: "0 rows" },
  { who: "user B", action: "delete", target: "A's habits", result: "rows still there" },
  { who: "user B", action: "insert", target: "a habit as A", result: "denied by RLS" },
  { who: "visitor", action: "read", target: "A's habits", result: "0 rows" },
]

function AttackSection() {
  return (
    <section
      id="gate"
      className="mx-auto grid w-full max-w-6xl scroll-mt-20 items-center gap-12 px-6 py-24 lg:grid-cols-2"
    >
      <div>
        <SectionLabel>The ship gate</SectionLabel>
        <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          AI-built apps work in the demo and leak in production.
        </h2>
        <p className="text-muted-foreground mt-5 leading-relaxed">
          One missing Row Level Security policy lets any signed-in user read everyone&apos;s data. So before an app can
          ship, Ore signs up two real users, gives user A a row in every table, and has user B try to read, change,
          delete and forge them through Supabase&apos;s Data API. A signed-out visitor tries too.
        </p>
        <ul className="mt-6 grid gap-2.5 text-sm sm:grid-cols-2">
          {[
            "Production build in the VM",
            "Sign-up through Supabase Auth",
            "Cross-user attack on every table",
            "Supabase Security Advisor clean",
          ].map((c) => (
            <li key={c} className="flex items-center gap-2">
              <span className="flex size-5 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                <Check className="size-3" />
              </span>
              {c}
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground mt-6 text-sm">
          If anything gets through, you see exactly what. Ask the agent to fix it, then run the gate again.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border bg-neutral-950 font-mono text-xs text-neutral-300 shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-2.5 text-neutral-500">
          <span>cross-user attack · table habits</span>
          <span className="text-emerald-400">0 leaks</span>
        </div>
        <div className="flex flex-col gap-2.5 p-4">
          {ATTACK.map((a) => (
            <div key={a.who + a.action} className="grid grid-cols-[64px_56px_1fr_auto] items-center gap-3">
              <span className={a.who === "visitor" ? "text-sky-400" : "text-violet-400"}>{a.who}</span>
              <span className="text-neutral-100">{a.action}</span>
              <span className="truncate text-neutral-500">
                {a.target} <span className="text-neutral-600">→</span> {a.result}
              </span>
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] tracking-wide text-emerald-400 uppercase">
                blocked
              </span>
            </div>
          ))}
          <div className="mt-2 border-t border-neutral-800 pt-3 text-neutral-500">
            <span className="text-emerald-400">✓</span> Every table held. Deploy unlocked.
          </div>
        </div>
      </div>
    </section>
  )
}

/* ---------------------------------------------------------- how it works */

const STEPS = [
  {
    title: "Describe it",
    body: "A sentence or two is enough. Ore plans the app and starts right away.",
  },
  {
    title: "Watch it build",
    body: "An agent writes the app in its own Linux VM, with tables, auth and RLS in its own Supabase project. Every step shows up live, next to a running preview.",
  },
  {
    title: "Attack it",
    body: "The ship gate builds for production, signs up two users and attacks one from the other.",
  },
  {
    title: "Ship it",
    body: "Deploy unlocks only when every check passes. One click puts it on Vercel.",
  },
]

function HowItWorks() {
  return (
    <section className="mx-auto w-full max-w-6xl px-6 py-24">
      <SectionLabel>How it works</SectionLabel>
      <h2 className="mb-10 text-3xl font-semibold tracking-tight sm:text-4xl">From a sentence to a safe deploy</h2>
      <ol className="grid overflow-hidden rounded-xl border sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <li
            key={s.title}
            className={cn(
              "bg-card/40 flex flex-col gap-3 p-6",
              i > 0 && "border-t sm:border-t-0",
              i % 2 === 1 && "sm:border-l",
              i >= 2 && "sm:border-t lg:border-t-0",
              i > 0 && "lg:border-l",
            )}
          >
            <span className="text-muted-foreground font-mono text-xs">[{i + 1}]</span>
            <h3 className="font-medium">{s.title}</h3>
            <p className="text-muted-foreground text-sm leading-relaxed">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

/* --------------------------------------------------------- under the hood */

const PARTS = [
  { icon: Server, title: "Its own VM", body: "A full Linux VM per app, forked from a ready image in about a second." },
  { icon: Database, title: "Its own Supabase", body: "A fresh project per app: Postgres, Auth, RLS and migrations." },
  { icon: Bot, title: "A coding agent", body: "Claude Code writes the app and fixes what you ask for in the chat." },
  { icon: Cloud, title: "One-click deploy", body: "A production build on Vercel, once the gate is green." },
]

function UnderTheHood() {
  return (
    <section className="mx-auto w-full max-w-6xl px-6 pb-28">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PARTS.map((p) => (
          <div key={p.title} className="bg-card/40 rounded-xl border p-5">
            <p.icon className="text-muted-foreground mb-4 size-5" />
            <h3 className="text-sm font-medium">{p.title}</h3>
            <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">{p.body}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------- final cta */

function FinalCta() {
  return (
    <section className="px-6 pb-24">
      <div className="relative isolate mx-auto max-w-6xl overflow-hidden rounded-2xl border px-6 py-20 text-center">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_60%_80%_at_50%_100%,color-mix(in_oklab,var(--color-emerald-500)_16%,transparent),transparent)]"
        />
        <h2 className="text-3xl font-semibold tracking-tight sm:text-5xl">What should we build?</h2>
        <p className="text-muted-foreground mx-auto mt-4 max-w-md">
          Create an account, describe your first app, and watch Ore try to break it.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Button size="lg" className="h-11 px-5" render={<Link href="/login?mode=signup" />} nativeButton={false}>
            Sign up
            <ArrowRight data-icon="inline-end" />
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="h-11 px-5"
            render={<Link href="/login" />}
            nativeButton={false}
          >
            Sign in
          </Button>
        </div>
      </div>
    </section>
  )
}
