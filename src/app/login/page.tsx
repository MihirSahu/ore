import { LoginForm } from "@/components/login-form"

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { mode } = await searchParams
  return <LoginForm initialMode={mode === "signup" ? "up" : "in"} />
}
