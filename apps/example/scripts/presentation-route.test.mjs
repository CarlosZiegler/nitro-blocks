import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveExampleRoute } from "../src/presentation-route.ts";
import { takes } from "./promo-takes.mjs";

test("the normal launch and component routes keep the catalog shell", () => {
  for (const route of [undefined, "catalog", "voice-ring", "chart-bench"]) {
    assert.deepEqual(resolveExampleRoute(route), { route, present: false });
  }
  for (const query of ["", "?present=0", "?present=true", "?preview=1", "?present=1&present=0"]) {
    assert.deepEqual(resolveExampleRoute(`nitroui://component/voice-ring${query}`), {
      route: "voice-ring",
      present: false,
    });
  }
});

test("only supported component URLs can opt into presentation", () => {
  assert.deepEqual(resolveExampleRoute("nitroui://component/voice-ring?present=1"), {
    route: "voice-ring",
    present: true,
  });
  assert.equal(resolveExampleRoute("nitroui://component/button?present=1").present, false);
  assert.equal(resolveExampleRoute("nitroui://catalog?present=1").present, false);
  assert.equal(resolveExampleRoute("https://component/voice-ring?present=1").present, false);
});

test("every effect and chart recording uses a presentation URL", () => {
  for (const take of takes.filter(({ group }) => group !== "Showcase")) {
    const slug = take.name === "liquid-metal-light" ? "liquid-metal" : take.name;
    assert.deepEqual(resolveExampleRoute(take.route), { route: slug, present: true });
  }
});
