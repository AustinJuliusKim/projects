import { test } from "node:test";
import assert from "node:assert/strict";
import { registerNativeToken } from "./pushCore.mjs";

function fake({ check = "prompt", request = "granted", emit = ["registration", { value: "ab12" }] } = {}) {
  const listeners = {};
  const calls = [];
  return {
    calls,
    listeners,
    checkPermissions: async () => ({ receive: check }),
    requestPermissions: async () => (calls.push("request"), { receive: request }),
    addListener: async (name, fn) => {
      listeners[name] = fn;
      return { remove: () => delete listeners[name] };
    },
    register: async () => {
      calls.push("register");
      if (emit) listeners[emit[0]](emit[1]);
    },
  };
}

test("prompts, registers, returns the token and removes listeners", async () => {
  const plugin = fake();
  const prompts = [];
  assert.equal(await registerNativeToken(plugin, { onPrompt: (r) => prompts.push(r) }), "ab12");
  assert.deepEqual(prompts, ["granted"]);
  assert.deepEqual(plugin.listeners, {});
});

test("already granted: no prompt, no beacon", async () => {
  const plugin = fake({ check: "granted" });
  const prompts = [];
  await registerNativeToken(plugin, { onPrompt: (r) => prompts.push(r) });
  assert.deepEqual(plugin.calls, ["register"]);
  assert.deepEqual(prompts, []);
});

test("denied never registers", async () => {
  const plugin = fake({ request: "denied" });
  assert.equal(await registerNativeToken(plugin), null);
  assert.deepEqual(plugin.calls, ["request"]);
});

test("registration error and silence both resolve null", async () => {
  assert.equal(await registerNativeToken(fake({ emit: ["registrationError", {}] })), null);
  assert.equal(await registerNativeToken(fake({ emit: null }), { timeoutMs: 5 }), null);
});
