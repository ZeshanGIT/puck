import type { clientApi } from "@puck/client";
import type { FunctionReturnType } from "convex/server";
import { Pressable, StyleSheet, View } from "react-native";
import { formatTimerTime, timerFraction, useTimerNow } from "../timerClock";
import { Btn } from "../ui/Btn";
import { Text } from "../ui/Text";
import { useTheme } from "../ui/theme";

export type RunningTimer = FunctionReturnType<typeof clientApi.timers.running>[number];

export function RunningTimers({ timers, onCancel, onOpen }: {
  timers: readonly RunningTimer[];
  onCancel: (timer: RunningTimer) => void;
  onOpen: (timer: RunningTimer) => void;
}) {
  const { tokens: t } = useTheme();
  const now = useTimerNow();
  return (
    <View style={styles.list}>
      {timers.map((timer) => {
        const fraction = timerFraction(timer.endsAt, timer.durationMs, now);
        return (
          <View key={timer.id} style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open ${timer.label} timer`}
              onPress={() => onOpen(timer)} style={styles.copy}>
              <View style={styles.heading}>
                <Text style={[styles.label, { color: t.ink }]}>{timer.label}</Text>
                <Text style={[styles.time, { color: t.ink }]}>{formatTimerTime(timer.endsAt - now)}</Text>
              </View>
              <Text style={{ color: t.ink2 }}>{timer.botName}</Text>
              <View style={[styles.track, { backgroundColor: t.fill2 }]} accessibilityRole="progressbar"
                accessibilityLabel="Time remaining" accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}>
                <View style={[styles.fill, { backgroundColor: t.primary, width: `${fraction * 100}%` }]} />
              </View>
            </Pressable>
            <Btn variant="line" label="Cancel" onPress={() => onCancel(timer)} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16, gap: 10 },
  card: {
    padding: 14, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16,
    flexDirection: "row", alignItems: "center", gap: 14,
  },
  copy: { flex: 1, gap: 6 },
  heading: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 10 },
  label: { flex: 1, fontSize: 17, fontWeight: "700" },
  time: { fontSize: 17, fontVariant: ["tabular-nums"], fontWeight: "700" },
  track: { height: 6, borderRadius: 3, overflow: "hidden", marginTop: 4 },
  fill: { height: "100%", borderRadius: 3 },
});
