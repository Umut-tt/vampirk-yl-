"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | null = null;

export function subscribeToRoom(
  code: string,
  onChange: () => void,
  onStatus: (connected: boolean) => void,
): (() => void) | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  browserClient ??= createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const channel: RealtimeChannel = browserClient
    .channel(`game:${code}`, { config: { broadcast: { self: false } } })
    .on("broadcast", { event: "room-changed" }, () => onChange())
    .subscribe((status) => {
      const connected = status === "SUBSCRIBED";
      onStatus(connected);
      if (connected) onChange();
    });
  return () => { void browserClient?.removeChannel(channel); };
}
