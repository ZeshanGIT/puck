import type { Command } from "commander";
import { botRequest } from "./backend";
import { openBot, type Runtime } from "./commands";
import { CliError } from "./errors";

export function parseTimerDuration(text: string): number {
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/u.exec(text.trim());
  if (!match) throw new CliError("duration must look like 20m, 90s or 1h30m");
  const ms = (Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0)) * 1000;
  if (ms < 1000 || ms > 604_800_000) throw new CliError("duration must be between 1 second and 7 days");
  return ms;
}

type Options = { bot?: string; json?: boolean };
type Timer = { id: string; label: string; status: "running" | "done" | "canceled" };

function readTimer(value: unknown): Timer {
  if (!value || typeof value !== "object" || !("id" in value) || typeof value.id !== "string" ||
      !("label" in value) || typeof value.label !== "string" || !("status" in value) ||
      (value.status !== "running" && value.status !== "done" && value.status !== "canceled")) {
    throw new CliError("server did not return a timer");
  }
  return value as Timer;
}

function timerPath(id: string): string {
  if (!/^[a-z0-9]+$/u.test(id)) throw new CliError("timer id is not valid");
  return `/timers/${id}`;
}

async function timerClient(options: Options, runtime: Runtime) {
  const { config, botId, secret } = await openBot(options.bot, runtime);
  return (path: string, method: "GET" | "POST", body?: object) =>
    botRequest(config.siteUrl, path, method, botId, secret, body);
}

async function wait(timer: Timer, poll: () => Promise<Timer>, runtime: Runtime) {
  const sleep = runtime.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  while (timer.status === "running") {
    await sleep(2_000);
    timer = await poll();
  }
  return timer;
}

export function addTimerCommands(program: Command, runtime: Runtime) {
  const group = program.command("timer").description("manage phone timers; bots receive completion and cancellation by webhook");
  const command = (name: string, description: string) => group.command(name).description(description)
    .option("--bot <bot-id>", "bot id, or the default in config.json")
    .option("--json", "print the timer as JSON");
  const print = (timer: Timer, options: Options, text: string) =>
    runtime.stdout(`${options.json ? JSON.stringify(timer) : text}\n`);
  const report = (timer: Timer, options: Options) => {
    print(timer, options, `${timer.id} ${timer.status}`);
    if (timer.status === "canceled") throw new CliError("timer canceled");
  };

  command("start <duration>", "start a timer (20m, 90s or 1h30m)")
    .addHelpText("after", "\nThe bot webhook receives timer_finished or timer_canceled with timerId, label, message, startedAt, endsAt, status, and canceledBy when known.")
    .requiredOption("--label <text>", "timer label")
    .option("--message <text>", "show a message when the timer ends")
    .option("--wait", "manual poll (exit 0 done, 1 canceled); bots should use the webhook")
    .action(async (duration: string, options: Options & { label: string; message?: string; wait?: boolean }) => {
      const durationMs = parseTimerDuration(duration);
      const request = await timerClient(options, runtime);
      const timer = readTimer(await request("/timers", "POST", { durationMs, label: options.label, message: options.message }));
      print(timer, options, timer.id);
      if (options.wait) report(await wait(timer, async () => readTimer(await request(timerPath(timer.id), "GET")), runtime), options);
    });

  command("list", "list this bot’s recent timers").action(async (options: Options) => {
    const request = await timerClient(options, runtime);
    const result = await request("/timers", "GET");
    if (!Array.isArray(result)) throw new CliError("server did not return a timer list");
    const timers = result.map(readTimer);
    if (options.json) runtime.stdout(`${JSON.stringify(timers)}\n`);
    else for (const timer of timers) runtime.stdout(`${timer.id}\t${timer.status}\t${timer.label}\n`);
  });

  command("cancel <id>", "cancel a running timer").action(async (id: string, options: Options) => {
    const path = timerPath(id);
    const request = await timerClient(options, runtime);
    const timer = readTimer(await request(`${path}/cancel`, "POST"));
    print(timer, options, `${timer.id} ${timer.status}`);
  });

  command("wait <id>", "manual poll (exit 0 done, 1 canceled); bots should use the webhook").action(async (id: string, options: Options) => {
    const path = timerPath(id);
    const request = await timerClient(options, runtime);
    const poll = async () => readTimer(await request(path, "GET"));
    report(await wait(await poll(), poll, runtime), options);
  });
}
