import { Gem } from "lucide-react"
import { cn } from "@/lib/utils"

export function OreMark({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2 font-semibold tracking-tight", className)}>
      <span className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-md">
        <Gem className="size-4" />
      </span>
      Ore
    </div>
  )
}
