import { describe, it, expect } from "vitest";
import { entryHref, parseEntry, type Entry } from "./entry";

describe("entry", () => {
  it("round-trips through the URL", () => {
    const entries: Entry[] = [
      { kind: "landing" },
      { kind: "sign-in" },
      { kind: "join", program: undefined },
      { kind: "join", program: "madcow" },
    ];
    for (const e of entries) {
      expect(parseEntry(new URL(entryHref(e), "https://x.test").search, false)).toEqual(e);
    }
  });

  it("skips the pitch in the installed app, but not a link to join", () => {
    expect(parseEntry("", true)).toEqual({ kind: "sign-in" });
    expect(parseEntry("?join", true)).toEqual({ kind: "join", program: undefined });
  });

  it("ignores other queries", () => {
    expect(parseEntry("?utm_source=x", false)).toEqual({ kind: "landing" });
  });
});
