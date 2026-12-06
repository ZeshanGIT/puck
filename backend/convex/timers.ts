import { cancelStep, deliveryBackoffMs } from "@puck/shared";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { allocateQuestionId, insertAlert } from "./alerts";
import { postWebhook } from "./delivery";
import { deliveryRoute } from "./lib/builtInBot";
import { alertPushMode } from "./lib/botSettings";
import { requireClient } from "./lib/clientAuth";

function view(timer: Doc<"timers">) {
  const { _id, questionId, invitationId, botName, label, message, durationMs, startedAt, endsAt, status } = timer;
  return { id: _id, questionId, invitationId, botName, label, message, durationMs, startedAt: startedAt ?? null,
    endsAt: endsAt ?? null, status };
}

export async function timerForInvitation(ctx: QueryCtx, questionId: string) {
  return ctx.db.query("timers").withIndex("by_invitation", (q) => q.eq("invitationId", questionId)).unique();
}

async function find(ctx: QueryCtx, id: string) {
  const normalized = ctx.db.normalizeId("timers", id);
  return normalized ? ctx.db.get(normalized) : null;
}

export const start = internalMutation({
  args: { botId: v.id("bots"), label: v.string(), durationMs: v.number(), message: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const bot = await ctx.db.get(args.botId);
    if (!bot?.userId || (bot.pairingState !== "paired" || bot.removedAt !== undefined)) return null;
    const minutes = Math.floor(args.durationMs / 60_000);
    const seconds = Math.floor(args.durationMs / 1000) % 60;
    const duration = [minutes ? `${minutes}m` : "", seconds ? `${seconds}s` : ""].filter(Boolean).join(" ");
    const { questionId: invitationId } = await insertAlert(ctx, args.botId, {
      question: args.label,
      message: args.message ? `${duration} · ${args.message}` : duration,
      priority: "urgent",
      selectionMode: "single", presentation: "swipe", options: [
        { id: "timer_cancel", label: "Cancel timer", tone: "destructive" },
        { id: "timer_start", label: "Start timer", rec: true },
      ],
      scheduledFor: null,
    });
    const questionId = await allocateQuestionId(ctx);
    const id = await ctx.db.insert("timers", {
      ...args, owner: bot.userId, botName: bot.name, questionId, invitationId, status: "pending",
    });
    return view((await ctx.db.get(id))!);
  },
});

/** Resolve the invitation within the same transaction as the alert answer. */
export async function answerTimerInvitation(ctx: MutationCtx, questionId: string, start: boolean, clientId?: string) {
  const timer = await timerForInvitation(ctx, questionId);
  if (timer?.status !== "pending") return;
  if (!start) {
    await cancelRunning(ctx, timer, "app");
    return;
  }
  const bot = await ctx.db.get(timer.botId);
  if (bot?.userId !== timer.owner || bot.pairingState !== "paired" || bot.removedAt !== undefined) {
    await cancelRunning(ctx, timer);
    return;
  }
  const startedAt = Date.now();
  const endsAt = startedAt + timer.durationMs;
  await ctx.db.patch(timer._id, { status: "running", startedAt, endsAt, startedBy: clientId });
  await ctx.scheduler.runAt(endsAt, internal.timers.finish, { id: timer._id });
  await ctx.scheduler.runAfter(0, internal.push.sendTimer, { id: timer._id });
}

export const finish = internalMutation({
  args: { id: v.id("timers") },
  handler: async (ctx, { id }) => {
    const timer = await ctx.db.get(id);
    if (!timer || timer.status !== "running") return;
    const bot = await ctx.db.get(timer.botId);
    if (bot?.userId !== timer.owner || (bot.pairingState !== "paired" || bot.removedAt !== undefined)) {
      await cancelRunning(ctx, timer);
      return;
    }
    await ctx.db.patch(id, { status: "done" });
    await insertAlert(ctx, timer.botId, {
      question: timer.label, message: timer.message, priority: "urgent",
      selectionMode: "single", presentation: "choice", options: [{ id: "done", label: "Done" }],
      scheduledFor: null,
    }, timer.questionId);
    await queueWebhook(ctx, timer, "done");
  },
});

type CancelSource = "app" | "cli";

export async function cancelRunning(ctx: MutationCtx, timer: Doc<"timers">, canceledBy?: CancelSource) {
  if (timer.status !== "running" && timer.status !== "pending") return view(timer);
  await ctx.db.patch(timer._id, { status: "canceled" });
  if (timer.status === "running") {
    await ctx.scheduler.runAfter(0, internal.push.sendTimer, { id: timer._id });
  } else if (timer.invitationId) {
    const invitationId = timer.invitationId;
    const alert = await ctx.db.query("alerts").withIndex("by_questionId", (q) => q.eq("questionId", invitationId)).unique();
    if (alert && (alert.status === "pending" || alert.status === "snoozed" || alert.status === "scheduled") && cancelStep(alert.status) === "cancelled") {
      await ctx.db.patch(alert._id, { status: "cancelled", updatedAt: Date.now() });
      await ctx.scheduler.runAfter(0, internal.push.sendDismiss, { questionId: invitationId });
    }
  }
  await queueWebhook(ctx, timer, "canceled", canceledBy);
  return view({ ...timer, status: "canceled" });
}

export const byBot = internalQuery({
  args: { botId: v.id("bots"), id: v.string() },
  handler: async (ctx, { botId, id }) => {
    const timer = await find(ctx, id);
    return timer?.botId === botId ? view(timer) : null;
  },
});

export const list = internalQuery({
  args: { botId: v.id("bots") },
  handler: async (ctx, { botId }) => {
    const timers = await ctx.db.query("timers").withIndex("by_bot", (q) => q.eq("botId", botId))
      .order("desc").take(100);
    return timers.map(view);
  },
});

export const cancelByBot = internalMutation({
  args: { botId: v.id("bots"), id: v.string() },
  handler: async (ctx, { botId, id }) => {
    const timer = await find(ctx, id);
    return timer?.botId === botId ? cancelRunning(ctx, timer, "cli") : null;
  },
});

export const running = query({
  args: { clientId: v.string() },
  handler: async (ctx, { clientId }) => {
    const client = await requireClient(ctx, clientId);
    const timers = await ctx.db.query("timers")
      .withIndex("by_owner_status", (q) => q.eq("owner", client.userId!).eq("status", "running")).collect();
    return timers.flatMap((timer) => timer.startedAt === undefined || timer.endsAt === undefined ? [] : [{
      ...view(timer), startedAt: timer.startedAt, endsAt: timer.endsAt, startedBy: timer.startedBy,
    }]);
  },
});

export const cancel = mutation({
  args: { clientId: v.string(), id: v.string() },
  handler: async (ctx, { clientId, id }) => {
    const client = await requireClient(ctx, clientId);
    const timer = await find(ctx, id);
    if (!timer || timer.owner !== client.userId) throw new Error("timer not found");
    return cancelRunning(ctx, timer, "app");
  },
});

export const pushState = internalQuery({
  args: { id: v.id("timers") },
  handler: async (ctx, { id }) => {
    const timer = await ctx.db.get(id);
    if (!timer || timer.status === "done" || timer.startedAt === undefined || timer.endsAt === undefined) return null;
    const bot = await ctx.db.get(timer.botId);
    if (!bot || (timer.status === "running" && alertPushMode(bot, Date.now()) === "muted")) return null;
    const clients = await ctx.db.query("clients").withIndex("by_userId", (q) => q.eq("userId", timer.owner)).take(50);
    const tokens = [...new Set(clients.filter((client) => client.platform === "android").flatMap(
      (client) => client.pushToken ? [client.pushToken] : [],
    ))];
    return { timer: { ...view(timer), endsAt: timer.endsAt }, publicBotId: bot.id, tokens };
  },
});

async function queueWebhook(
  ctx: MutationCtx,
  timer: Doc<"timers">,
  status: "done" | "canceled",
  canceledBy?: CancelSource,
) {
  const bot = await ctx.db.get(timer.botId);
  if (!mayDeliver(timer, bot)) return;
  const event = status === "done" ? "timer_finished" : "timer_canceled";
  const { _id: timerId, label, message, startedAt, endsAt } = timer;
  const body = JSON.stringify({
    event, timerId, label, message: message ?? null, startedAt: startedAt ?? null, endsAt: endsAt ?? null, status, canceledBy,
  });
  await ctx.scheduler.runAfter(0, internal.timers.deliverWebhook, { timerId, event, body, attempt: 1 });
}

function mayDeliver(timer: Doc<"timers">, bot: Doc<"bots"> | null): bot is Doc<"bots"> {
  return bot !== null && bot.userId === timer.owner && bot.pairingState === "paired"
    && bot.removedAt === undefined && deliveryRoute(bot) === "webhook";
}

export const webhookDestination = internalQuery({
  args: { timerId: v.id("timers") },
  handler: async (ctx, { timerId }) => {
    const timer = await ctx.db.get(timerId);
    if (!timer) return null;
    const bot = await ctx.db.get(timer.botId);
    return mayDeliver(timer, bot) ? { url: bot.webhookUrl, header: bot.webhookHeader } : null;
  },
});

export const deliverWebhook = internalAction({
  args: {
    timerId: v.id("timers"),
    event: v.union(v.literal("timer_finished"), v.literal("timer_canceled")),
    body: v.string(),
    attempt: v.number(),
  },
  handler: async (ctx, args): Promise<null> => {
    const destination = await ctx.runQuery(internal.timers.webhookDestination, { timerId: args.timerId });
    if (!destination) return null;
    const result = await postWebhook(destination.url, destination.header, args.body);
    if (result.ok) {
      console.info(`${args.event} ${args.timerId} webhook delivered on attempt ${args.attempt}`);
      return null;
    }
    const delay = result.retry ? deliveryBackoffMs(args.attempt) : null;
    if (delay === null) throw new Error(`${args.event} ${args.timerId} webhook delivery failed: ${result.error}`);
    await ctx.scheduler.runAfter(delay, internal.timers.deliverWebhook, { ...args, attempt: args.attempt + 1 });
    return null;
  },
});
