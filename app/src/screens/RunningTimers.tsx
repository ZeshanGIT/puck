import type { clientApi } from "@puck/client";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Btn } from "../ui/Btn";
import { Text } from "../ui/Text";
import { useTheme } from "../ui/theme";

export type RunningTimer = FunctionReturnType<typeof clientApi.timers.running>[number];

function remaining(endsAt: number, now: number): string {
  const seconds = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const minutes = Math.floor(seconds / 60);
  const tail = String(seconds % 60).padStart(2, "0");
  if (minutes < 60) return `${minutes}:${tail}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${tail}`;
}

export function RunningTimers({ timers, onCancel }: {
  timers: readonly RunningTimer[];
  onCancel: (timer: RunningTimer) => void;
}) {
  const { tokens: t } = useTheme();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  return (
    <View style={styles.list}>
      {timers.map((timer) => (
        <View key={timer.id} style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
          <View style={styles.copy}>
            <Text style={[styles.label, { color: t.ink }]}>{timer.label}</Text>
            <Text style={{ color: t.ink2 }}>{timer.botName} · {remaining(timer.endsAt, now)}</Text>
          </View>
          <Btn variant="line" label="Cancel" onPress={() => onCancel(timer)} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16, gap: 10 },
  card: {
    padding: 14, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16,
    flexDirection: "row", alignItems: "center", gap: 12,
  },
  copy: { flex: 1, gap: 4 },
  label: { fontSize: 17, fontWeight: "700" },
});
