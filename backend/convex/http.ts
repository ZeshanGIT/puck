import {
  AlertValidationError,
  DEVICE_JWT_AUDIENCE,
  isBotId,
  isQuestionId,
  validateAlertTiming,
  validateCreateAlert,
  validateLiveCommand,
} from "@puck/shared";
import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { pickAlertExtras } from "./lib/alertFields";
import { hashSecret } from "./lib/crypto";
import {
  DeviceAuthError,
  SETUP_CODE_INVALID,
  deviceJwtIssuer,
  loadSigningKey,
  publicJwks,
  randomToken,
  signDeviceJwt,
} from "./lib/deviceAuth";

// HTTP endpoints, served at https://<deployment>.convex.site.
//
// POST /device/claim takes the setup code and returns a device secret once.
// POST /device/token exchanges that secret for a short-lived RS256 JWT.
// Neither value is written to logs. Mutations receive only hashes.
//
// POST /alerts and GET /alerts/:questionId authenticate with
// `X-Puck-Bot-Id` and `Authorization: Bearer <secret>`. The secret is hashed
// and compared with bots.secretHash. It is never stored or logged.

const http = httpRouter();

function json(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

http.route({
  path: "/health",
  method: "GET",
  handler: httpAction(async () => json({ ok: true, service: "puck" }, 200)),
});

// Public key for the device JWT. Private key material never leaves the signing helper.
http.route({
  path: "/.well-known/jwks.json",
  method: "GET",
  handler: httpAction(async () => {
    try {
      return json(await publicJwks(), 200);
    } catch (error) {
      if (error instanceof DeviceAuthError) return json({ error: "jwks unavailable" }, 500);
      throw error;
    }
  }),
});

http.route({
  path: "/device/claim",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ error: "body must be JSON" }, 400);
    }
    const setupCode = isRecord(body) && typeof body.setupCode === "string" ? body.setupCode : "";
    if (setupCode.length === 0 || setupCode.length > 256) {
      return json({ error: SETUP_CODE_INVALID }, 401);
    }
    const setupCodeHash = await hashSecret(setupCode.trim());
    const secret = randomToken("", 32);
    const secretHash = await hashSecret(secret);
    const deviceId = randomToken("dev_", 16);
    const tokenId = randomToken("tid_", 16);
    try {
      await ctx.runMutation(internal.device.storeClaim, {
        setupCodeHash,
        secretHash,
        deviceId,
        tokenId,
      });
    } catch (error) {
      return claimFailure(error);
    }
    return json({ deviceId, secret }, 200);
  }),
});

http.route({
  path: "/device/token",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const header = request.headers.get("authorization") ?? "";
    const secret = /^Bearer\s+(\S+)$/i.exec(header)?.[1] ?? "";
    if (secret.length < 20 || secret.length > 200) return json({ error: "unauthorized" }, 401);
    const secretHash = await hashSecret(secret);
    const tokenId = randomToken("tid_", 16);
    const issued = await ctx.runMutation(internal.device.beginToken, { secretHash, tokenId });
    if (!issued) return json({ error: "unauthorized" }, 401);
    try {
      const privateKey = await loadSigningKey();
      const token = await signDeviceJwt(privateKey, {
        issuer: deviceJwtIssuer(),
        audience: DEVICE_JWT_AUDIENCE,
        deviceId: issued.deviceId,
        tokenId: issued.tokenId,
        nowSeconds: Math.floor(Date.now() / 1000),
      });
      return json({ token }, 200);
    } catch (error) {
      if (error instanceof DeviceAuthError) return json({ error: "unauthorized" }, 401);
      throw error;
    }
  }),
});

http.route({
  path: "/bot-messages",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(ctx, request);
    if (auth instanceof Response) return auth;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ error: "body must be JSON" }, 400);
    }
    if (typeof body !== "object" || body === null || !("to" in body) || typeof body.to !== "string" || !isBotId(body.to)) {
      return json({ error: "target bot id is not valid" }, 400);
    }
    const { to, ...input } = body;
    const result = await ctx.runMutation(internal.botMessages.enqueue, {
      senderId: auth.botDocId,
      target: to,
      input: JSON.stringify(input),
    });
    return result.status !== undefined ? json({ error: result.error }, result.status) : json(result, 202);
  }),
});

http.route({
  path: "/alerts",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(ctx, request);
    if (auth instanceof Response) return auth;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ error: "body must be JSON" }, 400);
    }
    let input;
    try {
      input = validateCreateAlert(body);
      validateAlertTiming(input, Date.now());
    } catch (error) {
      if (error instanceof AlertValidationError) return json({ error: error.message }, 400);
      throw error;
    }
    const created = await ctx.runMutation(internal.alerts.create, {
      botDocId: auth.botDocId,
      question: input.question,
      priority: input.priority,
      selectionMode: input.selectionMode,
      presentation: input.presentation,
      options: input.options,
      scheduledFor: input.scheduledFor,
      ...pickAlertExtras(input),
    });
    return json({ questionId: created.questionId }, 201);
  }),
});

http.route({
  path: "/alerts",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(ctx, request);
    if (auth instanceof Response) return auth;
    const alerts = await ctx.runQuery(internal.alerts.listForBot, { botDocId: auth.botDocId });
    return json(alerts, 200);
  }),
});

http.route({
  pathPrefix: "/alerts/",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(ctx, request);
    if (auth instanceof Response) return auth;
    const match = /^\/alerts\/([^/]+)\/cancel$/u.exec(new URL(request.url).pathname);
    const questionId = match ? decodeURIComponent(match[1] ?? "") : "";
    if (!isQuestionId(questionId)) return json({ error: "alert not found" }, 404);
    try {
      const cancelled = await ctx.runMutation(internal.alerts.cancel, {
        botDocId: auth.botDocId,
        questionId,
      });
      return json(cancelled, 200);
    } catch (error) {
      return alertFailure(error);
    }
  }),
});

http.route({
  pathPrefix: "/alerts/",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(ctx, request);
    if (auth instanceof Response) return auth;
    const questionId = decodeURIComponent(new URL(request.url).pathname.slice("/alerts/".length));
    if (!isQuestionId(questionId)) return json({ error: "alert not found" }, 404);
    const status = await ctx.runQuery(internal.alerts.getStatus, {
      botDocId: auth.botDocId,
      questionId,
    });
    if (status === null) return json({ error: "alert not found" }, 404);
    return json(status, 200);
  }),
});

// POST /status: a live activity (N8). Same bot-secret auth as POST /alerts. The body is one of
// start, step, steps or end (validateLiveCommand); each returns 200 {ok: true}, and start also the
// activityId. A step, steps or end with no running activity is 409.
http.route({
  path: "/status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(ctx, request);
    if (auth instanceof Response) return auth;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ error: "body must be JSON" }, 400);
    }
    let command;
    try {
      command = validateLiveCommand(body);
    } catch (error) {
      if (error instanceof AlertValidationError) return json({ error: error.message }, 400);
      throw error;
    }
    try {
      switch (command.action) {
        case "start": {
          const started = await ctx.runMutation(internal.live.start, {
            botDocId: auth.botDocId,
            title: command.title,
            steps: command.steps,
            link: command.link,
            note: command.note,
          });
          return json({ ok: true, activityId: started.activityId }, 200);
        }
        case "step":
          await ctx.runMutation(internal.live.step, { botDocId: auth.botDocId, step: command.step, note: command.note });
          return json({ ok: true }, 200);
        case "steps":
          await ctx.runMutation(internal.live.steps, { botDocId: auth.botDocId, steps: command.steps });
          return json({ ok: true }, 200);
        case "note":
          await ctx.runMutation(internal.live.note, { botDocId: auth.botDocId, note: command.note });
          return json({ ok: true }, 200);
        case "end":
          await ctx.runMutation(internal.live.end, { botDocId: auth.botDocId, state: command.state, note: command.note });
          return json({ ok: true }, 200);
      }
    } catch (error) {
      return liveFailure(error);
    }
  }),
});

http.route({
  path: "/timers",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(ctx, request);
    if (auth instanceof Response) return auth;
    const body: unknown = await request.json().catch(() => null);
    if (!isRecord(body) || typeof body.durationMs !== "number" ||
        !Number.isSafeInteger(body.durationMs) || body.durationMs < 1000 || body.durationMs > 604_800_000) {
      return json({ error: "duration must be between 1 second and 7 days" }, 400);
    }
    try {
      const input = validateCreateAlert({
        question: body.label, message: body.message, priority: "urgent",
        selectionMode: "single", options: [],
      });
      const timer = await ctx.runMutation(internal.timers.start, {
        botId: auth.botDocId, durationMs: body.durationMs, label: input.question, message: input.message,
      });
      return timer ? json(timer, 201) : json({ error: "timer requires a bot paired to an account" }, 403);
    } catch (error) {
      if (error instanceof AlertValidationError) return json({ error: error.message }, 400);
      throw error;
    }
  }),
});

http.route({
  path: "/timers",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(ctx, request);
    if (auth instanceof Response) return auth;
    return json(await ctx.runQuery(internal.timers.list, { botId: auth.botDocId }), 200);
  }),
});

for (const method of ["GET", "POST"] as const) {
  http.route({
    pathPrefix: "/timers/",
    method,
    handler: httpAction(async (ctx, request) => {
      const auth = await authenticate(ctx, request);
      if (auth instanceof Response) return auth;
      const pathname = new URL(request.url).pathname;
      const match = (method === "GET" ? /^\/timers\/([a-z0-9]+)$/u : /^\/timers\/([a-z0-9]+)\/cancel$/u).exec(pathname);
      if (!match?.[1]) return json({ error: "timer not found" }, 404);
      const args = { botId: auth.botDocId, id: match[1] };
      const timer = method === "GET"
        ? await ctx.runQuery(internal.timers.byBot, args)
        : await ctx.runMutation(internal.timers.cancelByBot, args);
      return timer ? json(timer, 200) : json({ error: "timer not found" }, 404);
    }),
  });
}

function liveFailure(error: unknown): Response {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("no running activity")) return json({ error: "no running activity" }, 409);
  if (message.includes("at most")) return json({ error: message.replace(/^.*?at most/, "at most") }, 400);
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function alertFailure(error: unknown): Response {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("not found")) return json({ error: "alert not found" }, 404);
  if (message.includes("already answered")) return json({ error: "alert is already answered" }, 409);
  throw error;
}

function claimFailure(error: unknown): Response {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("already claimed")) return json({ error: "a device is already claimed" }, 409);
  if (message.includes("setup code")) return json({ error: SETUP_CODE_INVALID }, 401);
  if (message.includes("is not set")) return json({ error: "device claim is not configured" }, 500);
  throw error;
}

async function authenticate(
  ctx: ActionCtx,
  request: Request,
): Promise<{ botDocId: Id<"bots"> } | Response> {
  const botId = request.headers.get("x-puck-bot-id")?.trim() ?? "";
  const header = request.headers.get("authorization") ?? "";
  const secret = /^Bearer\s+(\S+)$/i.exec(header)?.[1] ?? "";
  if (!isBotId(botId) || secret.length === 0 || secret.length > 256) {
    return json({ error: "unauthorized" }, 401);
  }
  const secretHash = await hashSecret(secret);
  const result = await ctx.runQuery(internal.bots.authenticate, { botId, secretHash });
  if (!result.ok) {
    if (result.reason === "not_paired") return json({ error: "bot is not paired" }, 403);
    return json({ error: "unauthorized" }, 401);
  }
  return { botDocId: result.botDocId };
}

export default http;
