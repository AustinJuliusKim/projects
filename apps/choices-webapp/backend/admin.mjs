// Owner-only ops aggregates for the activity dashboard.
//
// Everything here is a PURE reducer over raw table items — no I/O — so it
// unit-tests without DynamoDB and structurally cannot leak a record: it only
// ever returns counts and frequency aggregates, never a game/user/code/token.
// This is the load-bearing enforcement of constitution rules 6 & 9 ("no
// tracking", "nothing that converts play into evidence") for the dashboard —
// anonymous aggregates only, no identifiable per-user view.
import { appleActive } from "./appstore.mjs";

const DEFAULT_CHOICE_FLOOR = 3;
const TOP_CHOICES_CAP = 15;

// Owner allowlist check. Gate on the Cognito `sub` (stable) rather than email
// (user-mutable). `adminSubsCsv` is the ADMIN_SUBS env value.
export function isAdmin(sub, adminSubsCsv) {
  if (!sub) return false;
  const allow = String(adminSubsCsv || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return allow.includes(sub);
}

// The synthetic canary (ops/canary.yaml) plays one real game a day with every
// choice starting "Canary " — never count it.
function isCanaryGame(choices) {
  return (
    Array.isArray(choices) &&
    choices.length > 0 &&
    choices.every((c) => String(c).startsWith("Canary "))
  );
}

const DAY_MS = 24 * 3600 * 1000;
// A game this young hasn't had a fair chance to be followed by another.
const LOOP_GRACE_DAYS = 3;
// Venture Plan kill criteria, judged 90 days after iOS launch.
const TRACTION_TARGETS = { monthlyUsers: 1000, payingSubscribers: 10, loopRate: 0.25 };

// One bucket per game: a store app if either player used one, else web.
// Games finished before tagging shipped are "unknown".
function gameApp(apps) {
  const used = [apps?.A, apps?.B];
  return ["ios", "android", "web"].find((app) => used.includes(app)) ?? "unknown";
}

// items: projected PAIR#, GAME# and USER# items. Returns counts only.
export function aggregateTraction(items = [], { now = Date.now() } = {}) {
  const pairingIdOf = (it) => it.pairingId ?? it.pk.slice("PAIR#".length);
  const canaries = new Set();
  for (const it of items) {
    const isPair = it.pk.startsWith("PAIR#");
    if (!isPair && !it.pk.startsWith("GAME#")) continue;
    if (isCanaryGame(isPair ? it.game?.choices : it.choices)) canaries.add(pairingIdOf(it));
  }

  const games = [];
  const latestNumber = new Map(); // pairingId -> highest game number seen
  const subs = { payingSubscribers: 0, cancelling: 0, complimentary: 0 };
  let accounts = 0;

  for (const it of items) {
    if (it.pk.startsWith("USER#")) {
      if (it.deletedAt != null) continue;
      accounts += 1;
      const { status, stripeSubId, cancelAtPeriodEnd } = it.premium ?? {};
      const stripePaying = Boolean(stripeSubId) && ["active", "past_due"].includes(status);
      // Sandbox purchases (TestFlight, App Review) are not money.
      const applePaying = !it.applePremium?.sandbox && appleActive(it.applePremium, now);
      if (stripePaying || applePaying) {
        subs.payingSubscribers += 1;
        // Churning only if every subscription they pay for is ending.
        if (
          (!stripePaying || cancelAtPeriodEnd) &&
          (!applePaying || it.applePremium.autoRenew === false)
        ) {
          subs.cancelling += 1;
        }
      } else if (!stripeSubId && status === "active") {
        subs.complimentary += 1;
      }
      continue;
    }
    const isGame = it.pk.startsWith("GAME#");
    if (!isGame && !it.pk.startsWith("PAIR#")) continue;
    const pairingId = pairingIdOf(it);
    if (canaries.has(pairingId)) continue;
    const number = (isGame ? it.number : it.gameNumber) ?? 0;
    latestNumber.set(pairingId, Math.max(latestNumber.get(pairingId) ?? 0, number));
    if (isGame) {
      games.push({ pairingId, number, completedAt: it.completedAt, app: gameApp(it.apps) });
    }
  }

  const daysAgo = (n) => now - n * DAY_MS;
  const last30 = games.filter((g) => g.completedAt >= daysAgo(30));
  const eligible = last30.filter((g) => g.completedAt <= daysAgo(LOOP_GRACE_DAYS));
  const looped = eligible.filter((g) => latestNumber.get(g.pairingId) > g.number);
  const byApp = Object.fromEntries(
    ["web", "ios", "android", "unknown"].map((app) => {
      const inApp = (g) => g.app === app;
      return [app, {
        games: last30.filter(inApp).length,
        pairings: new Set(last30.filter(inApp).map((g) => g.pairingId)).size,
        eligible: eligible.filter(inApp).length,
        looped: looped.filter(inApp).length,
      }];
    })
  );

  return {
    gamesCompleted30d: last30.length,
    gamesCompleted7d: games.filter((g) => g.completedAt >= daysAgo(7)).length,
    gamesCompletedPrev7d: games.filter(
      (g) => g.completedAt >= daysAgo(14) && g.completedAt < daysAgo(7)
    ).length,
    activePairings30d: new Set(last30.map((g) => g.pairingId)).size,
    loop: {
      eligible: eligible.length,
      looped: looped.length,
      rate: eligible.length ? looped.length / eligible.length : null,
    },
    byApp,
    ...subs,
    accounts,
    targets: { ...TRACTION_TARGETS },
    generatedAt: now,
  };
}

// pairItems: raw PAIR# items projected to { pk, game, userA, userB }.
// Returns anonymous aggregates only.
export function aggregateActive(pairItems = [], { choiceFloor = DEFAULT_CHOICE_FLOOR } = {}) {
  let gamesInProgress = 0;
  const byTurn = { A: 0, B: 0, done: 0 };
  const users = new Set();
  const choiceCounts = new Map(); // label -> # distinct active games it appears in

  const realPairs = pairItems.filter((it) => !isCanaryGame(it?.game?.choices));

  for (const it of realPairs) {
    const g = it?.game;
    if (!g || g.status !== "active") continue;
    gamesInProgress += 1;
    const turn = g.turn === "A" || g.turn === "B" ? g.turn : "done";
    byTurn[turn] += 1;
    if (it.userA) users.add(it.userA);
    if (it.userB) users.add(it.userB);
    // Count each distinct choice at most once per game (distinct-pairing count),
    // so the k-anon floor below counts games, not repeated labels.
    const seen = new Set();
    for (const c of g.choices ?? []) {
      const label = String(c ?? "").trim();
      const key = label.toLowerCase();
      if (!label || seen.has(key)) continue;
      seen.add(key);
      choiceCounts.set(label, (choiceCounts.get(label) ?? 0) + 1);
    }
  }

  // k-anonymity floor: only surface a choice appearing across >= floor distinct
  // active games. Text-only aggregate, same posture as the suggestion trie.
  const topChoicesInPlay = [...choiceCounts.entries()]
    .filter(([, n]) => n >= choiceFloor)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TOP_CHOICES_CAP)
    .map(([label, count]) => ({ label, count }));

  return {
    recentPairings: realPairs.length, // all PAIR# scanned (active + waiting + finished-within-TTL)
    gamesInProgress,
    activeByTurn: byTurn,
    distinctActiveUsers: users.size,
    topChoicesInPlay,
    choiceFloor,
  };
}
