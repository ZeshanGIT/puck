import { requireNativeModule } from "expo";

type FullScreenNative = {
  canUse: () => boolean;
  trackTimerNotification?: (tag: string, endsAt: number, durationMs: number) => void;
  leaveIfLocked?: () => boolean;
  goBack?: () => boolean;
  hasDndAccess?: () => boolean;
  isLocked?: () => boolean;
  isInCall?: () => boolean;
  createRingChannel?: (
    id: string,
    name: string,
    soundUri: string,
    stream: string,
    bypassDnd: boolean,
    headsUp: boolean,
  ) => boolean;
  pickRingtone?: (currentUri: string) => Promise<string | null>;
  ringtoneTitle?: (soundUri: string) => string | null;
  isAppInForeground?: () => boolean;
  isBatteryUnrestricted?: () => boolean;
  isScreenOn?: () => boolean;
  watchVolumeKeys?: () => boolean;
  requestUnlock?: () => Promise<string>;
  canDrawOverlay?: () => boolean;
  showOverlayCard?: (card: Record<string, string | number>) => boolean;
  showOverlayCardAsync?: (card: Record<string, string | number>) => Promise<boolean>;
  peekOverlayOpen?: () => OverlayOpen | null;
  overlayAlertReady?: (questionId: string) => boolean;
  reportAlertBlob?: (x: number, y: number, size: number) => boolean;
  takeOverlayBlobFlight?: () => boolean;
  hideOverlayCard?: (questionId: string) => boolean;
  showLiveFloat?: (spec: LiveFloatSpec) => boolean;
  hideLiveFloat?: (activityId: string | null) => void;
  restoreLiveFloat?: (activityId: string | null) => void;
  setOverlayChoices?: (questionId: string, json: string) => boolean;
  openAlertFullScreen?: (questionId: string) => boolean;
  startRing?: (questionId: string, sound: string, alarm: boolean, loopMs: number, title: string) => boolean;
  stopRing?: (questionId: string) => boolean;
  soundPolicy?: () => SoundPolicy | null;
  takeOverlayOpen?: () => { questionId: string; snooze: boolean; snoozeMinutes?: number; nonce?: number } | null;
  pendingOverlayReplies?: () => { questionId: string; text: string; nonce: number; optionIds?: string[] }[];
  clearOverlayReply?: (nonce: number) => boolean;
  addListener?: (
    eventName: "onVolumeKey" | "onOverlayOpen" | "onOverlayAction",
    listener: (event?: {
      questionId: string;
      snooze?: boolean;
      snoozeMinutes?: number;
      nonce?: number;
      action?: "dismiss" | "snooze" | "reply" | "later";
      text?: string;
      optionIds?: string[];
    }) => void,
  ) => { remove: () => void };
};

function nativeModule(): FullScreenNative | null {
  try {
    return requireNativeModule<FullScreenNative>("PuckFullScreenAccess");
  } catch {
    return null;
  }
}

/** Update the ongoing notification while Android keeps Puck's process alive. */
export function trackTimerNotification(tag: string, endsAt: number, durationMs: number): void {
  nativeModule()?.trackTimerNotification?.(tag, endsAt, durationMs);
}

/** True when Android will allow full-screen alert presentation over the lock screen. */
export function canUseFullScreenIntent(): boolean {
  try {
    return nativeModule()?.canUse() === true;
  } catch {
    return false;
  }
}

/**
 * After the last answer, leave the screen if the phone is still locked.
 * The installed app returns false until this native function is on the phone.
 */
export function leaveIfLocked(): boolean {
  try {
    return nativeModule()?.leaveIfLocked?.() === true;
  } catch {
    return false;
  }
}

/**
 * Sends Puck to the back, so the app he was in (or the home screen) is showing again. Used after
 * the alert screen is done and the phone is not locked. Returns false when there is no activity,
 * and in a build that predates this native function. Never throws.
 */
export function goBack(): boolean {
  try {
    return nativeModule()?.goBack?.() === true;
  } catch {
    return false;
  }
}

/**
 * True when Do Not Disturb access is allowed for Puck. Null when this build predates the native
 * function, so the caller can fall back to "asked".
 */
export function hasDndAccess(): boolean | null {
  try {
    const native = nativeModule();
    if (!native?.hasDndAccess) return null;
    return native.hasDndAccess() === true;
  } catch {
    return null;
  }
}

/**
 * True while the lock screen is showing, which is when an urgent alert covers it. Null when this
 * build predates the native function.
 */
export function isLocked(): boolean | null {
  try {
    const native = nativeModule();
    if (!native?.isLocked) return null;
    return native.isLocked() === true;
  } catch {
    return null;
  }
}

/**
 * True while the phone is in a call (or one is ringing, or a voice call runs in another app).
 * False when this build predates the native function, so an alert rings as usual.
 */
export function isInCall(): boolean {
  try {
    return nativeModule()?.isInCall?.() === true;
  } catch {
    return false;
  }
}

/** True when this build can create a ringing channel with a chosen ringtone. */
export function canCreateRingChannel(): boolean {
  try {
    return typeof nativeModule()?.createRingChannel === "function";
  } catch {
    return false;
  }
}

/** Which audio stream a ringing channel plays on: the ring volume, or the alarm stream (rings in silent mode). */
export type RingStream = "ring" | "alarm";

/**
 * Creates (or finds) a notification channel that plays `soundUri` once (the phone's default
 * ringtone when it is empty), on the ring stream or on the alarm stream, optionally overriding Do
 * Not Disturb. `headsUp` false keeps the sound but not the banner over other apps. Settings are
 * fixed once the channel exists. False when it could not be created.
 */
export function createRingChannel(
  id: string,
  name: string,
  soundUri: string,
  stream: RingStream,
  bypassDnd: boolean,
  headsUp: boolean,
): boolean {
  try {
    return nativeModule()?.createRingChannel?.(id, name, soundUri, stream, bypassDnd, headsUp) === true;
  } catch {
    return false;
  }
}

/** Opens the system ringtone picker. Resolves with the chosen ringtone's URI, or null when the person backed out. */
export async function pickRingtone(currentUri: string): Promise<string | null> {
  try {
    return (await nativeModule()?.pickRingtone?.(currentUri)) ?? null;
  } catch {
    return null;
  }
}

/** A ringtone's name as the system shows it; null when the phone cannot tell. */
export function ringtoneTitle(soundUri: string): string | null {
  try {
    return nativeModule()?.ringtoneTitle?.(soundUri) ?? null;
  } catch {
    return null;
  }
}

/** True while a Puck screen is on the display. False when the build cannot tell. */
export function isAppInForeground(): boolean {
  try {
    return nativeModule()?.isAppInForeground?.() === true;
  } catch {
    return false;
  }
}

/**
 * True when Puck's battery use is Unrestricted; false when Android may hold alerts back while the
 * phone is idle. Null when the build cannot tell.
 */
export function isBatteryUnrestricted(): boolean | null {
  try {
    const native = nativeModule();
    return typeof native?.isBatteryUnrestricted === "function" ? native.isBatteryUnrestricted() === true : null;
  } catch {
    return null;
  }
}

/** True while the screen is on. True when the build cannot tell, so nothing is held back for it. */
export function isScreenOn(): boolean {
  try {
    return nativeModule()?.isScreenOn?.() !== false;
  } catch {
    return true;
  }
}

/**
 * Calls `listener` when a volume key goes down in the app's window (the key still works as
 * usual). Returns the function that stops listening. Does nothing in a build without the native
 * hook.
 */
export function onVolumeKey(listener: () => void): () => void {
  try {
    const native = nativeModule();
    if (!native?.addListener) return () => {};
    native.watchVolumeKeys?.();
    const subscription = native.addListener("onVolumeKey", listener);
    return () => subscription.remove();
  } catch {
    return () => {};
  }
}

/** How a request to dismiss the lock screen ended. */
export type UnlockResult = "unlocked" | "cancelled" | "error";

/**
 * Asks Android to dismiss the lock screen (fingerprint or PIN where set; a swipe lock goes with no
 * prompt). Resolves at once with "unlocked" when the phone is not locked. In a build without the
 * native function it is "unlocked" only when the phone is known to be unlocked, otherwise "error".
 * Never throws.
 */
export async function requestUnlock(): Promise<UnlockResult> {
  try {
    const native = nativeModule();
    if (!native?.requestUnlock) return isLocked() === false ? "unlocked" : "error";
    const result = await native.requestUnlock();
    return result === "unlocked" || result === "cancelled" ? result : "error";
  } catch {
    return "error";
  }
}

/** True when Puck may draw the compact alert card over other apps (the person grants it in Android). */
export function canDrawOverlay(): boolean {
  try {
    return nativeModule()?.canDrawOverlay?.() === true;
  } catch {
    return false;
  }
}

export interface OverlayCardContent {
  questionId: string;
  label: string;
  title: string;
  body: string;
  background: string;
  ink: string;
  ink2: string;
  accent: string;
  /** The bot's base colour and its deep edge colour, and the text colour that sits on the bot colour. */
  botColour: string;
  botDeep: string;
  onBot: string;
  /** The blob: body fill, rim ("" for none), body path in a 100 x 100 box, and tilt in degrees. */
  blobFill: string;
  blobRim: string;
  blobPath: string;
  blobTilt: number;
  /** The colour the card grows into when it is pulled down: the app's screen background. */
  screen: string;
  /**
   * The card's edge, `#AARRGGBB`, so it stands apart from any wallpaper; native falls back to a faint
   * ink line when it is missing.
   */
  edge?: string;
  /** The alert screen's bot wash, `#AARRGGBB`; the opening sheet grows into it. */
  wash?: string;
}

/** Shows the compact card for an alert, replacing one already up. False without the permission. Never throws. */
export async function showOverlayCard(card: OverlayCardContent): Promise<boolean> {
  try {
    const native = nativeModule();
    if (native?.showOverlayCardAsync) return await native.showOverlayCardAsync({ ...card });
    return native?.showOverlayCard?.({ ...card }) === true;
  } catch {
    return false;
  }
}

/** Removes the card when it is showing this alert. Never throws. */
/**
 * A bot's live task floating over other apps: a pill with its avatar in a progress ring, opening
 * into a card. Colours are `#rrggbb` (or `#AARRGGBB`). `stepKey` changes when the task moves to
 * another step: the person's "hide" lasts until then.
 */
export interface LiveFloatSpec {
  activityId: string;
  botName: string;
  title: string;
  stepLine: string;
  note: string | null;
  state: "running" | "done" | "failed" | "stale";
  stepKey: string;
  /** 0 to 1 along the steps; null for a task with no steps. */
  progress: number | null;
  background: string;
  ink: string;
  ink2: string;
  botColour: string;
  blobFill: string;
  blobRim: string;
  blobPath: string;
  blobTilt: number;
  ok: string;
  danger: string;
}

/** Shows or updates the floating card. False when it cannot be drawn (no permission, older build). */
export function showLiveFloat(spec: LiveFloatSpec): boolean {
  try {
    return nativeModule()?.showLiveFloat?.(spec) === true;
  } catch {
    return false;
  }
}

/** Shows the floating card again with the task's last update, even if the person hid it. */
export function restoreLiveFloat(activityId: string | null): void {
  try {
    nativeModule()?.restoreLiveFloat?.(activityId);
  } catch {
    // Nothing to bring back.
  }
}

/** Takes the floating card away: for this task, or (null) whatever is showing. */
export function hideLiveFloat(activityId: string | null): void {
  try {
    nativeModule()?.hideLiveFloat?.(activityId);
  } catch {
    // Nothing is floating.
  }
}

export function hideOverlayCard(questionId: string): void {
  try {
    nativeModule()?.hideOverlayCard?.(questionId);
  } catch {
    // No card is drawn, or it is already gone.
  }
}

/**
 * An open from the compact card: the alert, and whether a snooze was chosen. `snoozeMinutes` is 0
 * for the Snooze button (show the choices), the length a swipe picked (5 or 10), or -1 for "until
 * I'm back".
 */
export interface OverlayOpen {
  questionId: string;
  snooze: boolean;
  snoozeMinutes: number;
  /** Unique per request (0 from an older build), so one request arriving twice is acted on once. */
  nonce: number;
}

/**
 * A dismiss, snooze or reply on the compact card, reported while the app is running. A reply
 * carries its `text`; `nonce` is unique per reply, so it can be cleared once it is taken.
 */
export interface OverlayAction {
  questionId: string;
  /** "later": swiped down; the alert waits under Needs you and keeps its reminders. */
  action: "dismiss" | "snooze" | "reply" | "later";
  text?: string;
  nonce?: number;
  /** The answer picked on the card (swipe up), for "reply". */
  optionIds?: string[];
}

/** An answer given on the compact card (picked or typed) and kept on the phone until JavaScript takes it. */
export interface OverlayReply {
  questionId: string;
  text: string;
  nonce: number;
  optionIds?: string[];
}

/** An answer the bottom card offers when swiped up (`cardChoices.ts`). */
export interface OverlayChoice {
  id: string;
  label: string;
  /** Plain-text description; "" for none. */
  desc: string;
  /** The bot recommends it. */
  rec: boolean;
  risky: boolean;
  open: boolean;
}

/** Gives the card showing this alert its answers, once they are known. Never throws. */
export function setOverlayChoices(questionId: string, choices: OverlayChoice[]): void {
  try {
    nativeModule()?.setOverlayChoices?.(questionId, JSON.stringify(choices));
  } catch {
    // Older build: the card offers only a way into the alert.
  }
}

/** Replies typed on the card that JavaScript has not taken yet (for example, while Puck was closed). */
export function takeOverlayReplies(): OverlayReply[] {
  try {
    return nativeModule()?.pendingOverlayReplies?.() ?? [];
  } catch {
    return [];
  }
}

/** Forgets one card reply once it is sent or queued. Never throws. */
export function clearOverlayReply(nonce: number): void {
  try {
    nativeModule()?.clearOverlayReply?.(nonce);
  } catch {
    // Already cleared, or this build predates the function.
  }
}

/** The card open that started a cold start, taken once; null otherwise. */
export function takeOverlayOpen(): OverlayOpen | null {
  try {
    const opened = nativeModule()?.takeOverlayOpen?.();
    return opened
      ? { questionId: opened.questionId, snooze: opened.snooze === true, snoozeMinutes: opened.snoozeMinutes ?? 0, nonce: opened.nonce ?? 0 }
      : null;
  } catch {
    return null;
  }
}

/** Read pending native routing without consuming it during React rendering. */
export function peekOverlayOpen(): OverlayOpen | null {
  try { return nativeModule()?.peekOverlayOpen?.() ?? null; } catch { return null; }
}

/** The phone's ringer mode and whether Do Not Disturb is on. */
export interface SoundPolicy {
  ringer: "normal" | "vibrate" | "silent";
  dnd: boolean;
}

/** What the phone says about silent mode and Do Not Disturb now; null on an older build (Puck then lets the notification ring). */
export function soundPolicy(): SoundPolicy | null {
  try { return nativeModule()?.soundPolicy?.() ?? null; } catch { return null; }
}

/**
 * Puck plays the alert's ringtone itself, so another app's notification sound cannot cut it off.
 * `alarm` plays it on the alarm stream (through silent mode or Do Not Disturb); `loopMs` > 0
 * repeats it that long. False when it cannot (older build, or Android refused): let the
 * notification ring instead.
 */
export function startRing(questionId: string, sound: string, alarm: boolean, loopMs: number | null, title: string): boolean {
  try { return nativeModule()?.startRing?.(questionId, sound, alarm, loopMs ?? -1, title) === true; } catch { return false; }
}

/** Stops the ringtone Puck plays for this alert (any alert when no id is given). */
export function stopRing(questionId?: string): void {
  try { nativeModule()?.stopRing?.(questionId ?? ""); } catch { /* Older client. */ }
}

/**
 * Brings Puck to the front on this alert, over the app in use (the person chose full screen while
 * the phone is in use). Needs the overlay permission. False when it cannot: show the card instead.
 */
export function openAlertFullScreen(questionId: string): boolean {
  try { return nativeModule()?.openAlertFullScreen?.(questionId) === true; } catch { return false; }
}

/** Release the native launch cover after the requested screen commits. */
export function overlayAlertReady(questionId: string): void {
  try { nativeModule()?.overlayAlertReady?.(questionId); } catch { /* Older client. */ }
}

/**
 * Tells the card where the full-screen alert draws the bot's blob (window dp, which is screen dp in
 * this edge-to-edge app), so a card opening the app flies its blob to that spot.
 */
export function reportAlertBlob(x: number, y: number, size: number): void {
  try { nativeModule()?.reportAlertBlob?.(x, y, size); } catch { /* Older client. */ }
}

/**
 * True once after a card opened the app by flying its blob onto the alert's: the alert then skips
 * its own arrival bounce, since the blob is already in place.
 */
export function takeOverlayBlobFlight(): boolean {
  try { return nativeModule()?.takeOverlayBlobFlight?.() === true; } catch { return false; }
}

/** Calls `listener` when a tap on the card (or its Snooze) arrives while the app is running. */
export function subscribeOverlayOpen(listener: (open: OverlayOpen) => void): () => void {
  try {
    const native = nativeModule();
    if (!native?.addListener) return () => {};
    const subscription = native.addListener("onOverlayOpen", (event) => {
      if (event) listener({ questionId: event.questionId, snooze: event.snooze === true, snoozeMinutes: event.snoozeMinutes ?? 0, nonce: event.nonce ?? 0 });
    });
    return () => subscription.remove();
  } catch {
    return () => {};
  }
}

/** Calls `listener` when the card is dismissed or snoozed, so JavaScript can stop the alert's speech. */
export function subscribeOverlayAction(listener: (action: OverlayAction) => void): () => void {
  try {
    const native = nativeModule();
    if (!native?.addListener) return () => {};
    const subscription = native.addListener("onOverlayAction", (event) => {
      if (event?.action) {
        listener({
          questionId: event.questionId,
          action: event.action,
          text: event.text,
          nonce: event.nonce,
          ...(Array.isArray(event.optionIds) && event.optionIds.length > 0 ? { optionIds: event.optionIds } : {}),
        });
      }
    });
    return () => subscription.remove();
  } catch {
    return () => {};
  }
}
