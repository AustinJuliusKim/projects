import React, { useEffect, useState } from "react";
import { getAdminTraction } from "@/lib/api.js";
import { getProfile, signIn } from "@/lib/auth.js";
import StatTile from "@/features/admin/StatTile.jsx";
import Button from "@/components/Button.jsx";

// Owner-only view of the Venture Plan kill criteria. Fetched on mount and on
// Refresh only: the backing Scan is wider than the dashboard's, so no polling.
export default function TractionPanel() {
  const signedIn = Boolean(getProfile());
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setBusy(true);
    setError(null);
    try {
      setData(await getAdminTraction());
    } catch (err) {
      setError(err.code === "NOT_ADMIN" ? "This panel is owner-only." : err.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (signedIn) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div aria-busy={busy}>
      <header className="admin-head">
        <h1>Traction</h1>
        <p className="admin-sub">owner-only · kill criteria, judged 90 days after iOS launch</p>
      </header>

      {!signedIn ? (
        <div className="admin-empty">
          <p>Sign in as the owner to view traction.</p>
          <Button type="button" onClick={() => signIn()}>Sign in</Button>
        </div>
      ) : (
        <>
          {error && <p className="error">{error}</p>}
          {!data && busy && <p className="muted">Loading traction…</p>}
          {data && <Traction data={data} />}
          <Button type="button" variant="ghost" busy={busy} onClick={refresh}>
            Refresh
          </Button>
        </>
      )}
    </div>
  );
}

const percent = (rate) => (rate == null ? "—" : `${Math.round(rate * 100)}%`);

function Traction({ data }) {
  const { loop, targets } = data;
  return (
    <>
      <Criterion
        title="Monthly users"
        value={`about ${(data.activePairings30d * 2).toLocaleString()}`}
        target={`target ${targets.monthlyUsers.toLocaleString()}`}
        hint="An estimate: guests have no identity, so this is 2 × pairings that finished a game in the last 30 days."
      />
      <Criterion
        title="Paying subscribers"
        value={data.payingSubscribers}
        target={`target ${targets.payingSubscribers}`}
        hint="Accounts with a live paid subscription. Complimentary grants don't count."
      />
      <Criterion
        title="Games that loop"
        value={percent(loop.rate)}
        target={`target ${percent(targets.loopRate)}`}
        hint={`${loop.looped} of ${loop.eligible} games finished 3–30 days ago. Counts rematches in the same pairing only; it cannot see a guest starting a new pairing.`}
      />

      <div className="admin-tiles">
        <StatTile num={data.gamesCompleted7d} label="Games, last 7 days" />
        <StatTile num={data.gamesCompletedPrev7d} label="Games, 7 days before" />
        <StatTile num={data.gamesCompleted30d} label="Games, last 30 days" />
        <StatTile num={data.activePairings30d} label="Active pairings (30d)" />
        <StatTile num={data.accounts} label="Accounts" />
        <StatTile num={data.cancelling} label="Subscribers cancelling" />
        <StatTile num={data.complimentary} label="Complimentary Premium" />
      </div>

      {data.byApp && <ByApp byApp={data.byApp} />}

      <p className="admin-foot">
        updated {new Date(data.generatedAt).toLocaleTimeString()}
      </p>
    </>
  );
}

const APP_LABELS = { web: "Website", ios: "iPhone app", android: "Android app", unknown: "Not recorded" };

function ByApp({ byApp }) {
  const rows = Object.entries(APP_LABELS).filter(([app]) => byApp[app]?.games > 0);
  return (
    <section className="admin-panel">
      <h2>Where games were played (30d)</h2>
      {rows.length === 0 && <p className="muted">No finished games yet.</p>}
      {rows.map(([app, name]) => {
        const { games, pairings, eligible, looped } = byApp[app];
        return (
          <p key={app}>
            <strong>{name}:</strong> {games} games, {pairings} pairings,{" "}
            {percent(eligible ? looped / eligible : null)} loop
          </p>
        );
      })}
      <p className="admin-hint">
        A game counts as iPhone or Android if either player used that app. "Not recorded" is games
        from before this was tracked.
      </p>
    </section>
  );
}

function Criterion({ title, value, target, hint }) {
  return (
    <section className="admin-panel">
      <h2>{title}</h2>
      <div className="stat-num">{value}</div>
      <div className="stat-label">{target}</div>
      <p className="admin-hint">{hint}</p>
    </section>
  );
}
