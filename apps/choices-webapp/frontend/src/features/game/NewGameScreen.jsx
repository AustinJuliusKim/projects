import React from "react";
import { Dices, ArrowLeft } from "lucide-react";
import ChoiceInput from "@/features/game/ChoiceInput.jsx";
import FillMyFour from "@/features/game/FillMyFour.jsx";
import Button from "@/components/Button.jsx";

// Dedicated next-game screen (mirrors the create flow), shown when the
// winner card's "Start a new game" is tapped. Stateless by design: the
// choices and the fill4 provenance flag live in PlayView, so a
// "Back to results" round-trip keeps whatever was typed.
// Mirror of backend game.mjs MIN_CHOICES/MAX_CHOICES.
const MIN_CHOICES = 3;
const MAX_CHOICES = 8;

export default function NewGameScreen({
  other,
  choices,
  busy,
  error,
  pairEntries,
  trackOpts,
  requestFill,
  onFill,
  onChoiceChange,
  onAddChoice,
  onRemoveChoice,
  onClearAll,
  onSubmit,
  onBack,
  hub = null,
}) {
  // hub (release_replay_loop): { lastWinner, streak, chips, onChip,
  // autoOpened }. Absent = today's "New game" screen.
  const fillMyFour = (
    <FillMyFour
      context="pairing"
      trackOpts={trackOpts}
      request={requestFill}
      onFill={onFill}
    />
  );
  // Desktop only: popping the keyboard on a phone would hide the form.
  // The highlighted slot is the first empty row (hub mode only), so removing
  // a row above it can't strand the highlight.
  const slotIndex = hub ? choices.findIndex((c) => !c.trim()) : -1;
  const focusSlot =
    hub != null &&
    typeof window !== "undefined" &&
    window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
  return (
    <div className="container">
      {hub ? (
        <>
          <h1>Play again</h1>
          <p className="muted hub-last">
            Last time: {hub.lastWinner}
            {hub.streak > 0 && <> · {hub.streak}-day streak</>}
          </p>
        </>
      ) : (
        <>
          <h1>New game</h1>
          <p className="muted">Pick new choices. Player {other} cuts first.</p>
        </>
      )}
      <form onSubmit={onSubmit}>
        {!hub && fillMyFour}
        {choices.map((c, i) => (
          <div className="choice-row" key={i}>
            <ChoiceInput
              placeholder={hub && i === slotIndex ? "Something new?" : `Choice ${i + 1}`}
              value={c}
              pairEntries={pairEntries}
              trackOpts={trackOpts}
              highlight={hub != null && i === slotIndex}
              autoFocus={focusSlot && i === slotIndex}
              onChange={(v) => onChoiceChange(i, v)}
            />
            {choices.length > MIN_CHOICES && (
              <button
                type="button"
                className="choice-remove"
                aria-label={`Remove choice ${i + 1}`}
                onClick={() => onRemoveChoice(i)}
              >
                –
              </button>
            )}
          </div>
        ))}
        {choices.length < MAX_CHOICES && (
          <Button variant="ghost" type="button" onClick={onAddChoice}>
            + Add a choice
          </Button>
        )}
        {hub && hub.chips.length > 0 && (
          <div className="usual-suspects">
            <p className="muted usual-suspects-label">Usual suspects</p>
            <div className="usual-suspects-chips">
              {hub.chips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  className="chip"
                  onClick={() => hub.onChip(chip.label)}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {hub && fillMyFour}
        {error && <p className="error">{error}</p>}
        {/* Clear all is always rendered (disabled when empty) — no layout shift. */}
        <div className="form-actions">
          <Button
            variant="ghost"
            type="button"
            disabled={!choices.some((c) => c.trim())}
            onClick={onClearAll}
          >
            Clear all
          </Button>
          <Button
            variant="primary"
            type="submit"
            busy={busy}
            icon={busy ? undefined : Dices}
            disabled={choices.some((c) => !c.trim())}
          >
            {busy ? "Starting…" : hub ? "Start game" : "Start new game"}
          </Button>
        </div>
      </form>
      <div className="footer">
        <Button
          variant="ghost"
          onClick={onBack}
          icon={hub?.autoOpened ? undefined : ArrowLeft}
        >
          {hub?.autoOpened ? "See last result" : "Back to results"}
        </Button>
      </div>
    </div>
  );
}
