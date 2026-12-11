"use client"

import { ArrowUp } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type { Run } from "@/lib/types"

const BUSY = ["queued", "provisioning", "building", "gating", "deploying"]

export function ChatBox({ run }: { run: Run }) {
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const busy = BUSY.includes(run.status)
  const disabled = busy || sending || !run.vm_name

  async function send() {
    if (!text.trim() || disabled) return
    setSending(true)
    const res = await fetch(`/api/runs/${run.id}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    })
    setSending(false)
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      toast.error(body.error ?? "Couldn't send")
      return
    }
    setText("")
  }

  return (
    <div className="border-t p-3">
      <div className="bg-card focus-within:ring-ring/50 rounded-lg border p-2 focus-within:ring-3">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault()
              void send()
            }
          }}
          placeholder={busy ? "The agent is working…" : "Ask for a change…"}
          className="max-h-40 min-h-14 resize-none border-0 bg-transparent p-1 shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
        <div className="flex justify-end">
          <Button size="icon-sm" onClick={send} disabled={disabled || !text.trim()} aria-label="Send">
            <ArrowUp />
          </Button>
        </div>
      </div>
    </div>
  )
}
