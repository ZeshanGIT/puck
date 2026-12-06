import { trackTimerNotification } from "puck-full-screen";
import notifee, { AlarmType, AndroidImportance, AndroidNotificationSetting, AndroidVisibility, TriggerType } from "@notifee/react-native";
import { isQuestionId } from "@puck/shared";
import { notificationData, type FullScreenAlert } from "./fullscreenPayload";

export function timerPush(payload: unknown) {
  const data = notificationData(payload);
  if (!data || data.kind !== "timer") return null;
  const { questionId, botId, botName, label, timerMessage, status } = data;
  const endsAt = Number(data.endsAt);
  const durationMs = Number(data.durationMs);
  if (typeof questionId !== "string" || !isQuestionId(questionId) || typeof botName !== "string" ||
      typeof botId !== "string" || typeof label !== "string" || !Number.isSafeInteger(endsAt) ||
      (status !== "running" && status !== "canceled")) return null;
  return { questionId, botId, botName, label, endsAt, status, durationMs, message: typeof timerMessage === "string" ? timerMessage : "" };
}

const ongoingId = (id: string) => `timer-running-${id}`;
const backupId = (id: string) => `timer-backup-${id}`;
const countdownChannel = "puck-timers";

// An older start push can arrive after cancellation. Keep its deadline for this process.
const canceledThrough = new Map<string, number>();

export const TIMER_DONE_ACTION = "timer-done";

export async function removeCountdown(questionId: string): Promise<void> {
  await notifee.cancelDisplayedNotification(ongoingId(questionId), ongoingId(questionId));
}

export async function cancelTimerNotifications(questionId: string, endsAt?: number): Promise<void> {
  if (endsAt !== undefined && endsAt > Date.now()) canceledThrough.set(questionId, endsAt);
  await Promise.all([removeCountdown(questionId), notifee.cancelNotification(backupId(questionId))]);
}

/** Returns true if Android already displayed the backup. */
export async function takeTimerBackup(questionId: string): Promise<boolean> {
  const id = backupId(questionId);
  await Promise.all([removeCountdown(questionId), notifee.cancelTriggerNotification(id)]);
  return (await notifee.getDisplayedNotifications()).some((entry) => entry.id === id);
}

export async function showTimerNotifications(
  timer: NonNullable<ReturnType<typeof timerPush>>,
  ringChannel: (alert: FullScreenAlert) => Promise<string>,
): Promise<void> {
  if (timer.status === "canceled") {
    await cancelTimerNotifications(timer.questionId, timer.endsAt);
    return;
  }
  const { questionId, endsAt, botId, botName, label, message, durationMs } = timer;
  const now = Date.now();
  for (const [id, deadline] of canceledThrough) {
    if (deadline <= now) canceledThrough.delete(id);
  }
  if (endsAt <= now || canceledThrough.has(questionId)) return;
  await notifee.createChannel({ id: countdownChannel, name: "Running timers", importance: AndroidImportance.LOW });
  const id = ongoingId(questionId);
  const hasDuration = Number.isSafeInteger(durationMs) && durationMs > 0;
  const progress = hasDuration ? Math.min(100, Math.ceil((endsAt - now) / durationMs * 100)) : null;
  await notifee.displayNotification({
    id,
    data: { timerQuestionId: questionId },
    title: label,
    body: botName,
    android: {
      channelId: countdownChannel,
      tag: id,
      visibility: AndroidVisibility.PUBLIC,
      onlyAlertOnce: true,
      ...(progress === null ? {} : { progress: { max: 100, current: progress } }),
      ongoing: true,
      showChronometer: true,
      chronometerDirection: "down",
      timestamp: endsAt,
      timeoutAfter: Math.max(1, endsAt - Date.now()),
      pressAction: { id: "default" },
    },
  });
  if (hasDuration) trackTimerNotification(id, endsAt, durationMs);
  const channelId = await ringChannel({ questionId, question: label, botId, botName, priority: "urgent" });
  if (endsAt <= Date.now() || canceledThrough.has(questionId)) return;
  const settings = await notifee.getNotificationSettings();
  // Use the exact alarm permission if available, with an inexact idle alarm as the fallback.
  await notifee.createTriggerNotification(
    {
      id: backupId(questionId),
      title: label,
      body: message || `${botName} · Timer finished`,
      data: { questionId, kind: "timer-backup" },
      android: {
        channelId,
        autoCancel: true,
        pressAction: { id: "default" },
        actions: [{ title: "Done", pressAction: { id: TIMER_DONE_ACTION } }],
      },
    },
    {
      type: TriggerType.TIMESTAMP,
      timestamp: endsAt,
      alarmManager: { type: settings.android.alarm === AndroidNotificationSetting.ENABLED ? AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE : AlarmType.SET_AND_ALLOW_WHILE_IDLE },
    },
  );
}
