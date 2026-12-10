import { describe, expect, it } from "vitest";
import { newcomers, posterRoster } from "./poster-people";

const p = (id: string) => ({ id, name: id.toUpperCase() });

describe("poster roster", () => {
  it("splits invited people into here and waiting", () => {
    const r = posterRoster([p("a"), p("b"), p("c")], [p("b"), p("x")]);
    expect(r.here.map((x) => x.id)).toEqual(["b"]);
    expect(r.waiting.map((x) => x.id)).toEqual(["a", "c"]);
    expect(r.guests.map((x) => x.id)).toEqual(["x"]);
  });

  it("finds new arrivals but not me", () => {
    expect(newcomers(new Set(["a"]), [p("a"), p("b"), p("me")], "me").map((x) => x.id)).toEqual(["b"]);
  });
});
