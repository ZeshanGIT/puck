import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { allocateQuestionId, insertAlert } from "./alerts";
import { alertPushMode } from "./lib/botSettings";
import { requireClient } from "./lib/clientAuth";

function view(timer: Doc<"timers">) {
  const { _id, questionId, botName, label, message, durationMs, startedAt, endsAt, status } = timer;
  return { id: _id, questionId, botName, label, message, durationMs, startedAt, endsAt, status };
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
    const questionId = await allocateQuestionId(ctx);
    const startedAt = Date.now();
    const endsAt = startedAt + args.durationMs;
    const id = await ctx.db.insert("timers", {
      ...args, owner: bot.userId, botName: bot.name, questionId, startedAt, endsAt, status: "running",
    });
    await ctx.scheduler.runAt(endsAt, internal.timers.finish, { id });
    await ctx.scheduler.runAfter(0, internal.push.sendTimer, { id });
    return view((await ctx.db.get(id))!);
  },
});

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
  },
});

async function cancelRunning(ctx: MutationCtx, timer: Doc<"timers">) {
  if (timer.status !== "running") return view(timer);
  await ctx.db.patch(timer._id, { status: "canceled" });
  await ctx.scheduler.runAfter(0, internal.push.sendTimer, { id: timer._id });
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
    return timer?.botId === botId ? cancelRunning(ctx, timer) : null;
  },
});

export const running = query({
  args: { clientId: v.string() },
  handler: async (ctx, { clientId }) => {
    const client = await requireClient(ctx, clientId);
    const timers = await ctx.db.query("timers")
      .withIndex("by_owner_status", (q) => q.eq("owner", client.userId!).eq("status", "running")).collect();
    return timers.map(view);
  },
});

export const cancel = mutation({
  args: { clientId: v.string(), id: v.string() },
  handler: async (ctx, { clientId, id }) => {
    const client = await requireClient(ctx, clientId);
    const timer = await find(ctx, id);
    if (!timer || timer.owner !== client.userId) throw new Error("timer not found");
    return cancelRunning(ctx, timer);
  },
});

export const pushState = internalQuery({
  args: { id: v.id("timers") },
  handler: async (ctx, { id }) => {
    const timer = await ctx.db.get(id);
    if (!timer || timer.status === "done") return null;
    const bot = await ctx.db.get(timer.botId);
    if (!bot || (timer.status === "running" && alertPushMode(bot, Date.now()) === "muted")) return null;
    const clients = await ctx.db.query("clients").withIndex("by_userId", (q) => q.eq("userId", timer.owner)).take(50);
    const tokens = [...new Set(clients.filter((client) => client.platform === "android").flatMap(
      (client) => client.pushToken ? [client.pushToken] : [],
    ))];
    return { timer: view(timer), publicBotId: bot.id, tokens };
  },
});
