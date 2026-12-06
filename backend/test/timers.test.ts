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
  expect((await owner.query(api.timers.running, { clientId })).map((row) => row.id)).toContain(timer.id);
  expect((await owner.mutation(api.timers.cancel, { clientId, id: canceled.id })).status).toBe("canceled");
  await t.mutation(internal.timers.finish, { id: canceled.id });
  await t.mutation(internal.timers.finish, { id: timer.id });
  await t.mutation(internal.timers.finish, { id: timer.id });
  expect(await owner.query(api.timers.running, { clientId })).toEqual([]);
  expect((await t.query(internal.timers.byBot, { botId, id: timer.id }))?.status).toBe("done");
  const alert = await t.run(async (ctx) => ctx.db.query("alerts").unique());
  expect(alert).toMatchObject({
    questionId: timer.questionId, userId: "owner", priority: "urgent",
    status: "pending", options: [{ id: "done", label: "Done" }],
  });
  await t.finishInProgressScheduledFunctions();
});
