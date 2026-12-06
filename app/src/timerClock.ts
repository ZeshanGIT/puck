import { useEffect, useState } from "react";
import { AppState } from "react-native";

export function useTimerNow(active = true): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 250);
    const subscription = AppState.addEventListener("change", tick);
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [active]);
  return now;
}

export function timerFraction(endsAt: number, durationMs: number, now: number): number {
  return Math.max(0, Math.min(1, (endsAt - now) / durationMs));
}

export function formatTimerTime(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const tail = String(seconds % 60).padStart(2, "0");
  if (minutes < 60) return `${minutes}:${tail}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${tail}`;
}
