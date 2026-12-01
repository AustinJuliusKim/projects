---
title: "The loop is the easy part"
date: "2026-12-01"
description: "A hands-on tour of agent graph engineering in LangGraph.js — state, loops, checkpoints, interrupts, fan-out — and what happened when I let a gate graph build a feature on this blog."
tags: [agents, langgraph, claude-code]
draft: false
---

Sometime in July, "graph engineering" became a phrase people say on purpose. The definition going around is reasonable: design your agent system as nodes, edges and shared state, and treat a loop as the special case where a path returns to an earlier node. The advice that comes with it is better than most advice: get good at the loop first, and only split the work into a graph when the work forces you to.

I read that and felt the specific mild embarrassment of discovering you have been doing a thing that now has a name. Earlier this month I built a Claude Code skill that drives a coding goal through a small graph of sub-goals, each one gated by a shell command that has to exit 0 before the agent is allowed to call it done. I called it a gate graph. Apparently it was graph engineering the whole time, the way a person who owns a lot of plants is apparently "into biophilic design."

This post is two things. The first half is a tutorial: the core moves of agent graphs, built up one file at a time in LangGraph.js, every snippet run against the current release (`@langchain/langgraph` 1.7.5) with its real output pasted in. The second half is a case study: I pointed my gate-graph skill at a real feature on this blog, and the feature it built is the tag pages you can click on at the top of this post.

The punchline, which I'll spoil now because it's the thesis: the loop is the easy part. Every framework gives you the loop for free. The engineering is in one edge — the one that decides you're done — and whether the thing deciding is something the model can talk its way past.

## What a graph is, minus the vibes

Strip away the diagrams and an agent graph is four things:

- **State**: a typed object every node can read and write to.
- **Nodes**: functions that take the state and return a *partial update* to it.
- **Edges**: which node runs next. A normal edge always goes to the same place.
- **Conditional edges**: a function that looks at the state and returns the name of the next node. This is where all the interesting decisions live, and where all the interesting bugs live, which I suspect is not a coincidence.

A cycle is just a conditional edge that points backwards. That's the whole trick. Everything else is plumbing.

The model in every example below is a stub — LangChain's `FakeListChatModel`, which replays a list of canned replies in order. That's deliberate. I want you to see the graph's behaviour, not a model's mood on a given Tuesday, and I want every output in this post to be reproducible. Swapping in a real model is one line, and I'll show where. Snippets are trimmed for reading; the outputs are pasted unedited from the full files.

The running example is the smallest useful agent I could think of: **fix until green.** The model writes a function, something checks it, and if the check fails the model tries again with the failure message. The stub is scripted to be wrong twice and then right:

```ts
// common.ts
import { FakeListChatModel } from "@langchain/core/utils/testing";

export const TASK = "Write `function add(a, b)` that returns the sum of a and b.";

export const WRONG_THEN_RIGHT = [
  "function add(a, b) { return a - b; }",
  "function add(a, b) { return a * b; }",
  "function add(a, b) { return a + b; }",
];

export function makeStubModel(responses: string[] = WRONG_THEN_RIGHT) {
  return new FakeListChatModel({ responses });
}
// Real model, same interface:
//   import { ChatAnthropic } from "@langchain/anthropic";
//   const model = new ChatAnthropic({ model: "claude-sonnet-5-5", maxTokens: 1024 });
```

And the check, which is the most important function in this post and also the most boring one. It actually executes the candidate against test cases:

```ts
// common.ts (continued)
import vm from "node:vm";

export type Case = { args: number[]; expected: number };
export const CASES: Case[] = [
  { args: [1, 2], expected: 3 },
  { args: [0, 0], expected: 0 },
  { args: [2, 3], expected: 5 },
];

export function runCheck(code: string, cases: Case[] = CASES) {
  let fn: (...a: number[]) => unknown;
  try {
    fn = vm.runInNewContext(`(${code.trim().replace(/^function add/, "function")})`, {}, { timeout: 100 });
  } catch (e) {
    return { ok: false, message: `could not evaluate code: ${(e as Error).message}` };
  }
  for (const c of cases) {
    const got = fn(...c.args);
    if (got !== c.expected)
      return { ok: false, message: `add(${c.args.join(", ")}) returned ${String(got)}, expected ${c.expected}` };
  }
  return { ok: true, message: `all ${cases.length} cases passed` };
}
```

A public service announcement before anyone copies that: `node:vm` is not a security boundary. The timeout stops infinite loops; it does not stop a determined escape. It's fine for a tutorial where the "model" is an array I typed. For real model output, use a subprocess, a container or an isolate.

## Step 1: one node

```ts
// 01-minimal.ts
import { StateGraph, StateSchema, START, END } from "@langchain/langgraph";
import { HumanMessage } from "@langchain/core/messages";
import { z } from "zod";
import { TASK, makeStubModel } from "./common.js";

const State = new StateSchema({
  task: z.string().default(""),
  candidate: z.string().default(""),
});

const model = makeStubModel();

const generate: typeof State.Node = async (state) => {
  const reply = await model.invoke([new HumanMessage(state.task)]);
  return { candidate: reply.content as string };
};

const graph = new StateGraph(State)
  .addNode("generate", generate)
  .addEdge(START, "generate")
  .addEdge("generate", END)
  .compile();

console.log(await graph.invoke({ task: TASK }));
```

```text
{
  task: 'Write `function add(a, b)` that returns the sum of a and b.',
  candidate: 'function add(a, b) { return a - b; }'
}
```

A graph with one node is a function call wearing a lanyard, but it shows the shape. Two things are worth knowing if you learned LangGraph from an older tutorial.

First, state. In 1.7.5 there are three supported ways to declare it: `Annotation.Root`, a zod object schema, or `StateSchema` as above. `Annotation.Root` is *not* deprecated, whatever a blog post from last spring told you. What's deprecated is the original `new StateGraph({ channels })` constructor, and the `value:` option on `Annotation` (it's `reducer:` now).

Second, a node returns a **partial update**, not a new state. Plain fields are last-write-wins. If you want a field that accumulates — a log, a list of results — you give it a reducer, which we'll need in a minute.

## Step 2: the loop

Here's the whole agent. `generate` asks the model, `check` runs the code, and a conditional edge decides between three futures: done, try again, or give up.

```ts
// 02-loop.ts
import { StateGraph, StateSchema, ReducedValue, START, END } from "@langchain/langgraph";
import { HumanMessage } from "@langchain/core/messages";
import { z } from "zod";
import { makeStubModel, runCheck } from "./common.js";

const State = new StateSchema({
  task: z.string().default(""),
  candidate: z.string().default(""),
  feedback: z.string().default(""),
  attempts: z.number().default(0),
  status: z.string().default("running"),
  // A field with a reducer: each node returns ONE line, the reducer appends it.
  log: new ReducedValue(z.array(z.string()).default(() => []), {
    inputSchema: z.string(),
    reducer: (cur, next) => [...cur, next],
  }),
});

export function build(model = makeStubModel(), maxAttempts = 5) {
  const generate: typeof State.Node = async (s) => {
    const prompt = s.feedback ? `${s.task}\nPrevious attempt failed: ${s.feedback}` : s.task;
    const reply = await model.invoke([new HumanMessage(prompt)]);
    return { candidate: reply.content as string, attempts: s.attempts + 1, log: `generate #${s.attempts + 1}` };
  };

  // The check the model cannot fake: it really executes the code.
  const check: typeof State.Node = (s) => {
    const r = runCheck(s.candidate);
    return { feedback: r.ok ? "" : r.message, status: r.ok ? "green" : "red", log: `check: ${r.message}` };
  };

  const giveUp: typeof State.Node = (s) => ({ status: "gave_up", log: `giving up after ${s.attempts} attempts` });

  // The edge that matters.
  const route = (s: typeof State.State) =>
    s.status === "green" ? END : s.attempts >= maxAttempts ? "giveUp" : "generate";

  return new StateGraph(State)
    .addNode("generate", generate)
    .addNode("check", check)
    .addNode("giveUp", giveUp)
    .addEdge(START, "generate")
    .addEdge("generate", "check")
    .addConditionalEdges("check", route, ["generate", "giveUp", END])
    .addEdge("giveUp", END);
}
```

Run it:

```text
{
  candidate: 'function add(a, b) { return a + b; }',
  attempts: 3,
  status: 'green',
  log: [
    'generate #1',
    'check: add(1, 2) returned -1, expected 3',
    'generate #2',
    'check: add(1, 2) returned 2, expected 3',
    'generate #3',
    'check: all 3 cases passed'
  ]
}
```

Squint at `route` for a second, because it's the entire point of this post wearing a trench coat. It makes exactly one decision about whether we're done, and the evidence for that decision comes from `check`, which ran the code. It does not come from `generate`. The model never gets to say "I'm confident this is correct now." Its opinion about its own work isn't an input to the edge at all.

Drop the cap to 2 and you get the other ending:

```text
gave_up [
  'generate #1',
  'check: add(1, 2) returned -1, expected 3',
  'generate #2',
  'check: add(1, 2) returned 2, expected 3',
  'giving up after 2 attempts'
]
```

### What happens with no cap

I wanted to show what happens if you forget the attempt cap, so I made the stub always wrong and set `maxAttempts` to `Infinity`. My first version of that demo terminated happily, which confused me for longer than I'd like to admit. `FakeListChatModel` *wraps around* when it runs out of replies, so my "always wrong" model was wrong, wrong, and then cheerfully right. The stub had more persistence than my test design. With a genuinely single-reply stub, the graph runs until LangGraph's own step budget stops it:

```text
name: GraphRecursionError
lc_error_code: GRAPH_RECURSION_LIMIT
message: Recursion limit of 25 reached without hitting a stop condition. You can increase the limit by setting the "recursionLimit" config key.
```

Two things here that tutorials get wrong.

The limit is **25 by default and it counts steps, not loops.** Each node execution is a step, so generate-plus-check burns two per iteration, and your 25 is really about 12 attempts. It's set per call, at the top level of the config: `graph.invoke(input, { recursionLimit: 50 })`. It does not go under `configurable`, and yes, I tried that first.

More importantly: **`recursionLimit` is a fuse, not a stop condition.** The error message says so itself — "without hitting a stop condition." If the only thing ending your loop is the framework's step budget, your agent doesn't have a definition of failure; it has a crash. The attempt cap in state is the stop condition, because it routes to a node you wrote (`giveUp`), which can clean up, report, or ask for help. Anthropic's [write-up on agent patterns](https://www.anthropic.com/research/building-effective-agents) describes this generate-and-evaluate loop as working best "when we have clear evaluation criteria," and calls stopping conditions like an iteration cap "common." I'd go further. They're the part you're actually designing.

## Step 3: state that outlives the process

So far the graph's state lives in memory and dies with the process. Add a checkpointer and every step gets saved, keyed by a thread id:

```ts
// 03-checkpoint.ts
import { MemorySaver } from "@langchain/langgraph";
import { TASK } from "./common.js";
import { build } from "./02-loop.js";

const graph = build().compile({ checkpointer: new MemorySaver() });
const config = { configurable: { thread_id: "fix-add-1" } };
await graph.invoke({ task: TASK }, config);

console.log("step | source | next          | attempts | status");
for await (const s of graph.getStateHistory(config)) {
  console.log(
    String(s.metadata?.step).padStart(4), "|", String(s.metadata?.source).padEnd(6), "|",
    (s.next.join(",") || "-").padEnd(13), "|", String(s.values.attempts).padStart(8), "|", s.values.status,
  );
}
```

```text
step | source | next          | attempts | status
   6 | loop   | -             |        3 | green
   5 | loop   | check         |        3 | red
   4 | loop   | generate      |        2 | red
   3 | loop   | check         |        2 | red
   2 | loop   | generate      |        1 | red
   1 | loop   | check         |        1 | running
   0 | loop   | generate      |        0 | running
  -1 | input  | __start__     |        0 | running
```

That table is an audit trail you didn't have to write. History comes back newest first, one snapshot per step, including step -1 for the input. `MemorySaver` is dev-only — in production you'd use a database-backed saver — but the interface is the same.

You can also resume from any checkpoint, which the docs call time travel. I did, from step 2, and got `green attempts 4`. Four attempts — on a run that took three the first time. Replaying from a checkpoint doesn't replay a recording; it re-executes the nodes from that point. That re-calls the model, and my stateful stub was already on its fourth reply. With a real model you'd get a fresh, different answer. That's the right behaviour, but if you were picturing a VCR, you'll get a surprise. The checkpoint saves the state. It doesn't save what the model said.

## Step 4: putting a human on an edge

Some edges shouldn't be decided by code at all. Before anything irreversible — a deploy, a payment, an email to a person — you want a human to say yes. LangGraph's `interrupt()` pauses the graph mid-node and hands control back to you:

```ts
// 04-interrupt.ts (the interesting parts)
import { Command, MemorySaver, interrupt, isInterrupted, INTERRUPT } from "@langchain/langgraph";

const approve: typeof State.Node = (s) => {
  const decision = interrupt({ question: "Ship this code?", candidate: s.candidate }) as "yes" | "no";
  return { status: decision === "yes" ? "approved" : "rejected" };
};

// ... generate -> check -> (green ? approve : generate), approve -> (approved ? ship : END)
const graph = builder.compile({ checkpointer: new MemorySaver() });
const config = { configurable: { thread_id: "approval-1" } };

const paused = await graph.invoke({ task: TASK }, config);
if (isInterrupted(paused)) console.log("interrupt payload:", paused[INTERRUPT][0]?.value);
console.log("next:", (await graph.getState(config)).next);

const done = await graph.invoke(new Command({ resume: "yes" }), config);
console.log("final status:", done.status);
```

```text
interrupt payload: {
  question: 'Ship this code?',
  candidate: 'function add(a, b) { return a + b; }'
}
next: [ 'approve' ]
  [ship] deploying: function add(a, b) { return a + b; }
final status: shipped
```

Three things I learned by getting each one wrong:

1. **It needs a checkpointer.** Without one, `interrupt()` throws `GraphValueError: No checkpointer set`. That makes sense once you think about it: a pause has to be stored somewhere so it can be resumed later.
2. **`invoke` doesn't throw on an interrupt.** It returns the state with an `__interrupt__` key. Under `--strict`, TypeScript won't let you index that key directly, so narrow with `isInterrupted()` first.
3. **On resume, the interrupted node re-runs from the top.** The first time through, `interrupt()` pauses. On resume, the whole node runs again and `interrupt()` returns the human's answer. Anything with side effects placed *before* the `interrupt()` call will happen twice. Put side effects after it, or in a separate node.

## Step 5: fan-out

The last move is parallelism. A conditional edge can return a list of `Send` objects, and each one starts a branch with its own input. Here, one candidate gets checked against three test suites at once:

```ts
// 05-fanout.ts (core)
const fanOut = (s: typeof State.State) =>
  Object.keys(SUITES).map((suite) => new Send("runSuite", { suite, candidate: s.candidate }));

const graph = new StateGraph(State)
  .addNode("runSuite", runSuite)
  .addNode("summarize", summarize)
  .addConditionalEdges(START, fanOut, ["runSuite"])
  .addEdge("runSuite", "summarize") // waits for every branch
  .addEdge("summarize", END)
  .compile();
```

Feed it `Math.abs(a) + Math.abs(b)`, which is a correct implementation of addition for anyone who has never met a negative number:

```text
[
  { suite: 'basics', ok: true, message: 'all 1 cases passed' },
  { suite: 'negatives', ok: false, message: 'add(-1, -2) returned 3, expected -3' },
  { suite: 'zeros', ok: true, message: 'all 2 cases passed' }
]
FAILED: negatives
```

The branches all write to `results`, so `results` needs a reducer. Without one, concurrent writes to the same key in the same step are an error. Also, the default `graph.stream()` mode in 1.7.5 is `updates` (per-node changes), not `values` (full state), whatever an older tutorial says. Pass `streamMode` explicitly and you don't have to remember which.

That's the toolkit: state, nodes, conditional edges, cycles, checkpoints, interrupts and fan-out. You can build most agent architectures you've seen diagrammed out of those seven parts. Now for the part where I find out whether I actually believe what I just wrote.

## The case study: a gate graph builds a feature

My Claude Code skill, `/graph-loop`, is the same idea as `02-loop.ts`, scaled up from a function to a feature. Given a goal, it:

1. Breaks the goal into a small DAG of nodes.
2. Gives every node **gates**: shell commands whose exit codes prove the node done. Each node has *proof gates*, which are red now and must go green, and *regression gates*, which are green now and must stay green.
3. Runs a **baseline** before any code is written. A proof gate that's already green can't detect the work, so it's rejected.
4. Loops implement → run gates → diagnose, per node, until every gate is green or a node is provably stuck.
5. Commits once per green node, pushes, and opens a PR carrying the evidence.

It doesn't use LangGraph. The state is a `graph.json` file on disk, the nodes are steps a coding agent carries out, and the conditional edge is a small Node runner that executes the gates and records their exit codes. The agent never reports its own success. It asks the runner, and the runner reports exit codes from processes the agent doesn't control. If that sounds like `route` and `check` from Step 2, that's because it is.

The goal I gave it: **add tag index pages to this blog.** `/blog/tag/:tag` lists every published post with that tag, newest first. Tags on posts link there. The pages are prerendered at build time like the post pages, and an unknown tag gets a graceful not-found state.

I picked it partly because it's useful, and partly because this site's blog is build-only by design: it has no test suite. A gate graph with no existing gates has to write its own, which is where I expected things to get interesting.

### The graph it chose

Two nodes, in a straight line:

1. **`tag-core`**: a shared tag helper module plus the prerender step that writes `dist/blog/tag/<tag>/index.html`. Proof gates: a unit test on the helpers and a test that inspects the built files. Regression gate: the build.
2. **`tag-ui`**: the React route, the not-found state, and tag links on the index and post pages. Proof gates: three headless-browser smoke checks. Regression gate: the build.

Here's what one node looks like in `graph.json` after the run, trimmed:

```json
{
  "id": "tag-core",
  "needs": [],
  "gates": [
    { "id": "unit",  "origin": "scaffolded", "baseline": "red",
      "cmd": "node --test scripts/tag-utils.test.mjs", "mustMatch": "pass [1-9]" },
    { "id": "dist",  "origin": "scaffolded", "baseline": "red",
      "cmd": "npm run build && node --test scripts/tag-pages.dist.test.mjs", "mustMatch": "pass [1-9]" },
    { "id": "build", "origin": "existing",   "baseline": "green",
      "cmd": "npm run build" }
  ],
  "status": "passed",
  "attempts": [
    { "tree": "36cf213233aa", "results": [
      { "gate": "unit",  "pass": true, "exit": 0, "ms": 91 },
      { "gate": "dist",  "pass": true, "exit": 0, "ms": 3364 },
      { "gate": "build", "pass": true, "exit": 0, "ms": 3120 }
    ] }
  ]
}
```

`mustMatch` is a small paranoia I'm fond of. Exit 0 isn't enough on its own, because a test file that runs zero tests also exits 0. The output has to show at least one actual pass.

### What happened

Baseline: every proof gate red, every regression gate green, no gate rejected as unable to detect the work. Then `tag-core` passed on its first attempt, and `tag-ui` passed on its first attempt. `graph final` re-ran all seven gates, all green, and the tamper scan of the diff (for deleted tests, skips and loosened config) found nothing. Two commits, one PR. About four minutes of wall clock and roughly 27 tool calls.

The loop never looped.

I built a retry engine, with stuck detection keyed on normalised failure signatures and flaky-gate detection, and on its first real job none of it ran. I'm reporting that plainly, because a case study that only shows the machinery working is an advert. This run tells you nothing about the diagnose-and-retry half of the skill. The honest summary is: on a small, well-specified feature, a capable model did it right the first time, and the graph's job was to *prove* that rather than to rescue it.

Which turned out to be the more interesting job.

### Where the actual engineering was

Every surprise in the run was about the gates, not the code.

**The smoke test that couldn't see the thing it was testing.** The skill's default recipe for a web frontend is to serve the built site and point a headless browser at it. That's sensible, except that `vite preview` serves the app's root HTML shell for `/blog/tag/agents`, *not* the prerendered `dist/blog/tag/agents/index.html` file. So the browser checks were really testing the React app rendering client-side. They'd have stayed green if the prerender step wrote nothing at all. The only gate that could see the prerendered files was the one that opened them on disk. If I'd let the default recipe stand, the graph would have proved half the goal and reported all of it.

**A red baseline for the wrong reason looks the same as one for the right reason.** The unit test's baseline was red because the module it imports didn't exist yet: `ERR_MODULE_NOT_FOUND`, not a failed assertion. That's fine here, since the missing module is exactly what the node adds. But the runner can't tell an import error from a real assertion failure. "Red before" proves the gate *can* fail. It doesn't prove it fails *for the reason you think*. That check is still on the agent's honesty, and it's the one I'd most like to make mechanical.

**I nearly fixed a bug that didn't exist.** The agent's run journal flagged my reference doc, which says to match `# pass [1-9]` in Node test output. The agent reported that Node 22 prints `pass 1` with no `#`, so the example would fail forever on passing code, and it quietly switched to a looser pattern. I found that hilarious, and the first version of this post said so. Then a second agent, sent to fix the docs, actually ran Node 22 with its output piped and got `# pass 1`. The run's own evidence logs, sitting next to the journal, say `# pass 7`. The doc was fine. What was wrong was an agent's confident description of output it hadn't checked, and me repeating it without opening the log. That's the whole argument of this post, applied to its author: a claim isn't evidence, even when it's about evidence. (The looser pattern stayed anyway, because Node's terminal reporter prints `ℹ pass 1`, and a gate shouldn't care where its output goes.)

**Ordering was a hidden dependency.** The runner executes gates in the order they're listed, but nothing says so. Rather than assume the build gate ran first, the agent chained `npm run build &&` into every gate that needs built output. That costs three seconds a gate and removes a dependency nobody wrote down. I'd make the same call.

None of these are LangGraph problems or skill problems, exactly. They're the problem: **the conditional edge is only as good as the evidence it's fed**, and producing trustworthy evidence is most of the work.

## What transfers back to your graph

Whether you're using LangGraph, my skill, or a `while` loop you're slightly ashamed of, this is what I'd carry over:

- **Let a process decide "done", not the model.** An exit code from something the model doesn't control beats a sentinel string the model can just print. In LangGraph terms, the router should read state written by a check node, never state written by a generate node.
- **Give every loop a cap that routes somewhere.** `recursionLimit` is a fuse. An attempt count in state that routes to a give-up node is a stop condition. You want both, and you want to hit the second one first.
- **Prove your checks can fail before you trust them passing.** Run them once before the work exists. If a check is already green, it can't detect the work. If it's red for a reason unrelated to the work, it may never detect it.
- **Freeze the checks once the work starts.** Coding agents have been reported editing tests to make them pass. Lock the gate commands after the baseline, and scan the final diff for deleted tests, added skips and loosened config.
- **Keep the state somewhere you can read it.** A checkpointer, or a JSON file in the working tree. Anthropic's [write-up on long-running agent harnesses](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) keeps its feature list in JSON specifically because the model is "less likely to inappropriately change or overwrite" it than Markdown, and leaves the code committed and mergeable after each session. One commit per green node is the same idea.
- **Don't build a graph you don't need.** My two-node DAG was a straight line. The guide-writers are right: start with the loop, and add nodes when the work has genuinely independent parts that each need their own definition of done.

## The part where I click the tags

The feature is in [AustinJuliusKim/projects#113](https://github.com/AustinJuliusKim/projects/pull/113), with the gate evidence in the PR description. If you can click the tags at the top of this post, I merged it. If you can't, I'm still reading the diff, which, given everything above, is exactly what the graph wants me to do.

The code for every tutorial step ran against `@langchain/langgraph` 1.7.5 and `@langchain/core` 1.5.1. If you're on a later version and something has moved, the [langgraphjs repo](https://github.com/langchain-ai/langgraphjs) is the source of truth. That's what I ended up checking anyway.
