// The kinds of app Ore builds. Web is the default and the original flow;
// mobile (Expo) and desktop (Electron) reuse the same VM, Supabase project,
// agent and ship gate, and differ in their starter, preview, build and ship.
export type AppKind = "web" | "mobile" | "desktop"

export const APP_KINDS: AppKind[] = ["web", "mobile", "desktop"]

export const KIND_INFO: Record<
  AppKind,
  {
    label: string
    /** What the agent is told it's building. */
    noun: string
    placeholder: string
    /** Ship gate's build check. */
    buildDetail: string
    /** Deploy button and its finished state. */
    shipLabel: string
    shippedLabel: string
  }
> = {
  web: {
    label: "Web",
    noun: "web app",
    placeholder: "Describe a web app you want to build…",
    buildDetail: "next build succeeds inside the VM",
    shipLabel: "Deploy",
    shippedLabel: "Live",
  },
  mobile: {
    label: "Mobile",
    noun: "mobile app (Expo, React Native)",
    placeholder: "Describe a mobile app you want to build…",
    buildDetail: "expo export (web) succeeds inside the VM",
    shipLabel: "Deploy web build",
    shippedLabel: "Live",
  },
  desktop: {
    label: "Desktop",
    noun: "desktop app (Electron)",
    placeholder: "Describe a desktop app you want to build…",
    buildDetail: "Typecheck and Vite build succeed inside the VM",
    shipLabel: "Package Mac app",
    shippedLabel: "Packaged",
  },
}

export function isAppKind(v: unknown): v is AppKind {
  return typeof v === "string" && (APP_KINDS as string[]).includes(v)
}
