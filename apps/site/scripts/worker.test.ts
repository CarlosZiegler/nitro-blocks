import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../worker/index";

const ctx = { waitUntil() {} };

test("alternate hosts redirect before asset lookup and preserve the path and query", async () => {
  const env = {
    CANONICAL_ORIGIN: "https://docs.example/",
    ASSETS: {
      async fetch(): Promise<Response> {
        throw new Error("Unexpected asset lookup");
      },
    },
  };
  for (const path of ["/", "/docs/build-in-ci/", "/r/button.json", "/videos/test.mp4", "//a/b%20c"]) {
    const suffix = path + "?q=a%2Fb&q=two+words";
    const response = await worker.fetch(new Request("https://old.example" + suffix), env, ctx);
    assert.equal(response.status, 301);
    assert.equal(response.headers.get("location"), "https://docs.example" + suffix);
  }
});

test("canonical and unconfigured hosts forward the original asset request", async () => {
  for (const canonical of ["https://docs.example", undefined]) {
    const request = new Request((canonical ?? "http://localhost:8787") + "/docs/", {
      headers: { "If-None-Match": '"abc"' },
    });
    const env = {
      CANONICAL_ORIGIN: canonical,
      ASSETS: {
        async fetch(input: Request | string) {
          assert.equal(input, request);
          return new Response(null, { status: 304 });
        },
      },
    };
    assert.equal((await worker.fetch(request, env, ctx)).status, 304);
  }
});
