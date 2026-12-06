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
type Timer = { id: string; label: string; status: "pending" | "running" | "done" | "canceled" };

function readTimer(value: unknown): Timer {
  if (!value || typeof value !== "object" || !("id" in value) || typeof value.id !== "string" ||
      !("label" in value) || typeof value.label !== "string" || !("status" in value) ||
      (value.status !== "pending" && value.status !== "running" && value.status !== "done" && value.status !== "canceled")) {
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

export function addTimerCommands(program: Command, runtime: Runtime) {
  const group = program.command("timer").description("manage phone timers; bots receive completion and cancellation by webhook");
  const command = (name: string, description: string) => group.command(name).description(description)
    .option("--bot <bot-id>", "bot id, or the default in config.json")
    .option("--json", "print the timer as JSON");
  const print = (timer: Timer, options: Options, text: string) =>
    runtime.stdout(`${options.json ? JSON.stringify(timer) : text}\n`);
  command("start <duration>", "ask the phone to start a timer (20m, 90s or 1h30m)")
    .addHelpText("after", "\nThe bot webhook receives timer_finished or timer_canceled with timerId, label, message, startedAt, endsAt, status, and canceledBy when known.")
    .requiredOption("--label <text>", "timer label")
    .option("--message <text>", "show a message when the timer ends")
    .action(async (duration: string, options: Options & { label: string; message?: string }) => {
      const durationMs = parseTimerDuration(duration);
      const request = await timerClient(options, runtime);
      const timer = readTimer(await request("/timers", "POST", { durationMs, label: options.label, message: options.message }));
      print(timer, options, timer.id);
    });

  command("list", "list this bot’s recent timers").action(async (options: Options) => {
    const request = await timerClient(options, runtime);
    const result = await request("/timers", "GET");
    if (!Array.isArray(result)) throw new CliError("server did not return a timer list");
    const timers = result.map(readTimer);
    if (options.json) runtime.stdout(`${JSON.stringify(timers)}\n`);
    else for (const timer of timers) runtime.stdout(`${timer.id}\t${timer.status}\t${timer.label}\n`);
  });

  command("cancel <id>", "cancel a timer invitation or a running timer").action(async (id: string, options: Options) => {
    const path = timerPath(id);
    const request = await timerClient(options, runtime);
    const timer = readTimer(await request(`${path}/cancel`, "POST"));
    print(timer, options, `${timer.id} ${timer.status}`);
  });

}
