import { expect, test } from "bun:test";
import { createProgram } from "./program";
import { parseTimerDuration } from "./timers";

test("parses single and compound timer durations", () => {
  expect(parseTimerDuration("20m")).toBe(1_200_000);
  expect(parseTimerDuration("90s")).toBe(90_000);
  expect(parseTimerDuration("1h30m")).toBe(5_400_000);
  expect(parseTimerDuration("168h")).toBe(604_800_000);
});

test("rejects invalid timer durations", () => {
  for (const input of ["", "20", "-20m", "1m2h", "0s", "168h1s", "1.5h"]) {
    expect(() => parseTimerDuration(input)).toThrow();
  }
});

test("timer help has no polling command or flag", () => {
  const group = createProgram().commands.find((command) => command.name() === "timer")!;
  expect(group.commands.map((command) => command.name())).toEqual(["start", "list", "cancel"]);
  expect(group.commands.find((command) => command.name() === "start")?.options
    .some((option) => option.long === "--wait")).toBe(false);
});
