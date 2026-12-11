"use client"

import { useEffect, useRef } from "react"
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/client"

type Sub = {
  table: string
  filter?: string
  onChange: (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void
}

/** Subscribes to Postgres changes on Ore's tables (RLS applies). */
export function useRealtime(channel: string, subs: Sub[]) {
  const latest = useRef(subs)
  useEffect(() => {
    latest.current = subs
  })

  const key = subs.map((s) => `${s.table}:${s.filter ?? ""}`).join("|")
  useEffect(() => {
    const supabase = createClient()
    let ch = supabase.channel(channel)
    latest.current.forEach((s, i) => {
      ch = ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: s.table, ...(s.filter ? { filter: s.filter } : {}) },
        (payload) => latest.current[i]?.onChange(payload),
      )
    })
    let cancelled = false
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return
      if (data.session) void supabase.realtime.setAuth(data.session.access_token)
      ch.subscribe()
    })
    return () => {
      cancelled = true
      void supabase.removeChannel(ch)
    }
  }, [channel, key])
}
