import { useEffect } from "react";
import { BackHandler, StatusBar, StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { formatTimerTime, timerFraction, useTimerNow } from "../timerClock";
import { Btn } from "../ui/Btn";
import { Text } from "../ui/Text";
import { useTheme } from "../ui/theme";
import type { RunningTimer } from "./RunningTimers";

const RADIUS = 88;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function TimerScreen({ timer, onClose, onCancel }: {
  timer: RunningTimer;
  onClose: () => void;
  onCancel: () => void;
}) {
  const { tokens: t } = useTheme();
  const { width, height } = useWindowDimensions();
  const diameter = Math.min(340, width - 48, height * 0.46);
  const now = useTimerNow();
  const fraction = timerFraction(timer.endsAt, timer.durationMs, now);
  const time = formatTimerTime(timer.endsAt - now);
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);
  return (
    <View style={[styles.screen, { backgroundColor: t.bg }]}>
      <View style={styles.back}><Btn variant="ghost" label="Back" onPress={onClose} /></View>
      <View style={styles.main}>
        <Text accessibilityRole="header" style={[styles.title, { color: t.ink }]}>{timer.label}</Text>
        <Text style={[styles.bot, { color: t.ink2 }]}>{timer.botName}</Text>
        <View style={[styles.dial, { width: diameter, height: diameter }]} accessible
          accessibilityRole="progressbar" accessibilityLabel="Time remaining"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100), text: time }}>
          <Svg width={diameter} height={diameter} viewBox="0 0 200 200" importantForAccessibility="no">
            <Circle cx={100} cy={100} r={RADIUS} stroke={t.fill2} strokeWidth={9} fill="none" />
            {fraction > 0 ? <Circle cx={100} cy={100} r={RADIUS} stroke={t.primary} strokeWidth={9}
              strokeLinecap="round" fill="none" strokeDasharray={[CIRCUMFERENCE, CIRCUMFERENCE]}
              strokeDashoffset={CIRCUMFERENCE * (1 - fraction)} transform="rotate(-90 100 100)" /> : null}
          </Svg>
          <View style={styles.center} pointerEvents="none">
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.time, { color: t.ink }]}>{time}</Text>
          </View>
        </View>
      </View>
      <View style={styles.footer}><Btn variant="line" label="Cancel timer" onPress={onCancel} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingTop: StatusBar.currentHeight ?? 0 },
  back: { paddingHorizontal: 16, alignItems: "flex-start" },
  main: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, gap: 8 },
  title: { textAlign: "center", fontSize: 25, fontWeight: "800" },
  bot: { fontSize: 15 },
  dial: { marginTop: 16, justifyContent: "center", alignItems: "center" },
  center: { ...StyleSheet.absoluteFill, justifyContent: "center", alignItems: "center", paddingHorizontal: "12%" },
  time: { fontSize: 76, fontWeight: "800", fontVariant: ["tabular-nums"], letterSpacing: -3 },
  footer: { alignItems: "center", padding: 24 },
});
