// The app's Supabase client. Works on iOS, Android and the web build that
// Ore's preview shows. Sessions persist in AsyncStorage (localStorage on web).
import "react-native-url-polyfill/auto"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { createClient } from "@supabase/supabase-js"
import { AppState, Platform } from "react-native"

const url = process.env.EXPO_PUBLIC_SUPABASE_URL
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY

/** False until Ore has written the project's URL and key (the first minute of a build). */
export const supabaseReady = Boolean(url && key)

export const supabase = createClient(url || "http://localhost:54321", key || "not-ready", {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
})

// Native apps only refresh the session while in the foreground.
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh()
    else supabase.auth.stopAutoRefresh()
  })
}
