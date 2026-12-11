"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useRef, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OreMark } from "@/components/ore-mark"
import { createClient } from "@/lib/supabase/client"

export type LoginMode = "in" | "up"

export function LoginForm({ initialMode }: { initialMode: LoginMode }) {
  const router = useRouter()
  const [mode, setMode] = useState<LoginMode>(initialMode)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const form = useRef<HTMLFormElement>(null)

  async function submit() {
    // Empty fields would reach Supabase as an anonymous sign-up, which is off.
    if (!form.current?.reportValidity()) return
    setBusy(true)
    const supabase = createClient()
    const { error } =
      mode === "in"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password })
    setBusy(false)
    if (error) return toast.error(error.message)
    const { data } = await supabase.auth.getSession()
    if (!data.session) return toast.success("Check your email to confirm, then sign in")
    router.replace("/")
    router.refresh()
  }

  const signUp = mode === "up"
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <Link href="/" className="mb-2 w-fit">
            <OreMark />
          </Link>
          <CardTitle>{signUp ? "Create your Ore account" : "Sign in to Ore"}</CardTitle>
          <CardDescription>Describe an app. Ore builds it, attacks it and ships it.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            ref={form}
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete={signUp ? "new-password" : "current-password"}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={busy}>
              {busy ? (signUp ? "Creating account…" : "Signing in…") : signUp ? "Create account" : "Sign in"}
            </Button>
            <p className="text-muted-foreground text-center text-sm">
              {signUp ? "Already have an account?" : "New to Ore?"}{" "}
              <button
                type="button"
                className="text-foreground font-medium underline-offset-4 hover:underline"
                onClick={() => setMode(signUp ? "in" : "up")}
              >
                {signUp ? "Sign in" : "Create an account"}
              </button>
            </p>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
