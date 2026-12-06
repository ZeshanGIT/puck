import { expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import { newTest } from "./harness";

test("timer completion creates one urgent page, and cancel prevents a page", async () => {
  const t = newTest();
  const [botId, otherBot, clientId] = await t.run(async (ctx) => {
    const bot = { name: "Timer bot", secretHash: "", webhookUrl: "", webhookHeader: "", routine: "",
      pairingState: "paired", userId: "owner", createdAt: 0 };
    return [
      await ctx.db.insert("bots", { ...bot, id: "timer-12345" }),
      await ctx.db.insert("bots", { ...bot, id: "timer-45678" }),
      await ctx.db.insert("clients", {
        userId: "owner", platform: "android", name: "Pixel", lastSeenAt: 0, createdAt: 0,
      }),
    ] as const;
  });
  const owner = t.withIdentity({
    subject: "owner", issuer: `https://${(await import("@puck/shared")).DEV_CLERK_FRONTEND_API}`,
  });
  const start = () => t.mutation(internal.timers.start, { botId, label: "Shower", durationMs: 60000 });
  const timer = (await start())!;
  const canceled = (await start())!;
  expect(await t.query(internal.timers.byBot, { botId: otherBot, id: timer.id })).toBeNull();
  expect(await t.mutation(internal.timers.cancelByBot, { botId: otherBot, id: timer.id })).toBeNull();
  expect(timer).toMatchObject({ status: "pending", startedAt: null, endsAt: null });
  expect(await owner.query(api.timers.running, { clientId })).toEqual([]);
  const invitation = await t.run(async (ctx) => ctx.db.query("alerts")
    .withIndex("by_questionId", (q) => q.eq("questionId", timer.invitationId!)).unique());
  expect(invitation).toMatchObject({ presentation: "swipe", options: [
    { id: "timer_cancel", label: "Cancel timer", tone: "destructive" },
    { id: "timer_start", label: "Start timer" },
  ] });
  await owner.mutation(api.answers.snooze, { clientId, questionId: timer.invitationId!, until: null });
  expect((await t.query(internal.timers.byBot, { botId, id: timer.id }))?.status).toBe("pending");
  await owner.mutation(api.answers.record, { clientId, questionId: timer.invitationId!, optionIds: ["timer_start"] });
  expect((await owner.query(api.timers.running, { clientId }))[0]).toMatchObject({ id: timer.id, startedBy: clientId });
  await owner.mutation(api.answers.record, { clientId, questionId: canceled.invitationId!, optionIds: ["timer_cancel"] });
  expect((await t.query(internal.timers.byBot, { botId, id: canceled.id }))?.status).toBe("canceled");
  await t.mutation(internal.timers.finish, { id: canceled.id });
  await t.mutation(internal.timers.finish, { id: timer.id });
  await t.mutation(internal.timers.finish, { id: timer.id });
  expect(await owner.query(api.timers.running, { clientId })).toEqual([]);
  expect((await t.query(internal.timers.byBot, { botId, id: timer.id }))?.status).toBe("done");
  const alert = await t.run(async (ctx) => ctx.db.query("alerts")
    .withIndex("by_questionId", (q) => q.eq("questionId", timer.questionId)).unique());
  expect(await t.run(async (ctx) => ctx.db.query("alerts")
    .withIndex("by_questionId", (q) => q.eq("questionId", canceled.questionId)).unique())).toBeNull();
  expect(alert).toMatchObject({
    questionId: timer.questionId, userId: "owner", priority: "urgent",
    status: "pending", options: [{ id: "done", label: "Done" }],
  });
  await t.finishInProgressScheduledFunctions();
});

test("the owning webhook receives one finished event and cancellations from the app and CLI", async () => {
  const { ENCRYPTION_ENV, encryptHeader } = await import("../convex/lib/crypto");
  const originalKey = process.env[ENCRYPTION_ENV];
  const originalFetch = globalThis.fetch;
  const calls: { authorization: string | null; method: string | undefined; body: unknown }[] = [];
  process.env[ENCRYPTION_ENV] = btoa("0123456789abcdef0123456789abcdef");
  globalThis.fetch = Object.assign(async (_input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      authorization: new Headers(init?.headers).get("authorization"),
      method: init?.method,
      body: JSON.parse(String(init?.body)),
    });
    return new Response(null, { status: 204 });
  }, { preconnect: originalFetch.preconnect });
  try {
    const t = newTest();
    const header = await encryptHeader("Bearer test-header");
    const { botId, clientId } = await t.run(async (ctx) => ({
      botId: await ctx.db.insert("bots", {
        id: "timer-12345", name: "Timer bot", secretHash: "", webhookUrl: "https://example.invalid",
        webhookHeader: header, routine: "", pairingState: "paired", userId: "owner", createdAt: 0,
      }),
      clientId: await ctx.db.insert("clients", {
        userId: "owner", platform: "android", name: "Pixel", lastSeenAt: 0, createdAt: 0,
      }),
    }));
    const owner = t.withIdentity({
      subject: "owner", issuer: `https://${(await import("@puck/shared")).DEV_CLERK_FRONTEND_API}`,
    });
    const start = async (message?: string) =>
      (await t.mutation(internal.timers.start, { botId, label: "Test timer", durationMs: 60_000, message }))!;
    const invitation = await start("All done");
    await owner.mutation(api.answers.record, { clientId, questionId: invitation.invitationId!, optionIds: ["timer_start"] });
    const finished = (await t.query(internal.timers.byBot, { botId, id: invitation.id }))!;
    const cli = await start();
    const app = await start();
    await t.mutation(internal.timers.finish, { id: finished.id });
    await t.mutation(internal.timers.finish, { id: finished.id });
    await t.mutation(internal.timers.cancelByBot, { botId, id: cli.id });
    await t.mutation(internal.timers.cancelByBot, { botId, id: cli.id });
    await owner.mutation(api.timers.cancel, { clientId, id: app.id });
    await t.mutation(internal.timers.finish, { id: cli.id });
    // Zero-delay jobs become in-progress on the next event-loop turn.
    for (let turn = 0; turn < 50 && calls.length < 4; turn++) {
      await Bun.sleep(1);
      await t.finishInProgressScheduledFunctions();
    }
    const terminalCalls = calls.filter(({ body }) =>
      typeof body === "object" && body !== null && "event" in body &&
      (body.event === "timer_finished" || body.event === "timer_canceled"));
    expect(terminalCalls).toHaveLength(3);
    for (const [timer, event, status, canceledBy] of [
      [finished, "timer_finished", "done", undefined],
      [cli, "timer_canceled", "canceled", "cli"],
      [app, "timer_canceled", "canceled", "app"],
    ] as const) {
      const body = {
        timerId: timer.id, label: timer.label, message: timer.message ?? null,
        startedAt: timer.startedAt, endsAt: timer.endsAt, event, status,
        ...(canceledBy ? { canceledBy } : {}),
      };
      expect(terminalCalls).toContainEqual({ method: "POST", authorization: "Bearer test-header", body });
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env[ENCRYPTION_ENV];
    else process.env[ENCRYPTION_ENV] = originalKey;
  }
});
