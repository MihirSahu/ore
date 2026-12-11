import { Globe, Monitor, Smartphone } from "lucide-react"
import type { AppKind } from "@/lib/kinds"

export function KindIcon({ kind, className }: { kind: AppKind | undefined; className?: string }) {
  switch (kind) {
    case "mobile":
      return <Smartphone className={className} aria-label="Mobile app" />
    case "desktop":
      return <Monitor className={className} aria-label="Desktop app" />
    default:
      return <Globe className={className} aria-label="Web app" />
  }
}
