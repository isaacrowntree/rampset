import { describe, expect, it } from "vitest";
import { moveFor, movedPage, relatedOrigins } from "./moved";

const env = { APP_ORIGIN: "https://new.example", PREVIOUS_ORIGIN: "https://old.example" };

describe("moveFor", () => {
  it("sends the old address to the new, and names the old one at the new", () => {
    expect(moveFor("https://old.example/history", env)).toEqual({ movedTo: "https://new.example" });
    expect(moveFor("https://new.example/", env)).toEqual({ movedFrom: "old.example" });
  });

  it("is nothing anywhere else, or on a server that never moved", () => {
    expect(moveFor("http://localhost:8787/", env)).toEqual({});
    expect(moveFor("https://old.example/", {})).toEqual({});
    expect(moveFor("https://old.example/", { PREVIOUS_ORIGIN: env.PREVIOUS_ORIGIN })).toEqual({});
  });
});

describe("relatedOrigins", () => {
  it("vouches for the new address, only at the old one", async () => {
    const res = relatedOrigins("https://old.example/.well-known/webauthn", env)!;
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ origins: ["https://new.example"] });
    expect(relatedOrigins("https://new.example/.well-known/webauthn", env)).toBeNull();
    expect(relatedOrigins("https://old.example/", env)).toBeNull();
  });
});

describe("movedPage", () => {
  const to = (url: string) => movedPage(url, env)?.headers.get("location");

  it("sends every page at the old address to the same one at the new", () => {
    expect(movedPage("https://old.example/history", env)!.status).toBe(301);
    expect(to("https://old.example/workout?day=a")).toBe("https://new.example/workout?day=a");
    expect(to("http://old.example/history")).toBe("https://new.example/history");
    expect(to("https://old.example/")).toBe("https://new.example/?sign-in");
  });

  it("leaves what old passkeys and unsent workouts need, and every other address", () => {
    expect(to("https://old.example/.well-known/webauthn")).toBeUndefined();
    expect(to("https://old.example/api/sync")).toBeUndefined();
    expect(to("https://new.example/")).toBeUndefined();
    expect(movedPage("https://old.example/", {})).toBeNull();
  });
});
