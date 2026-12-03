import React from "react";
import { Dices, ArrowLeft } from "lucide-react";
import ChoiceForm from "@/features/game/ChoiceForm.jsx";
import FillMyFour from "@/features/game/FillMyFour.jsx";
import Button from "@/components/Button.jsx";
import { useFlag } from "@/lib/flags.jsx";

// Dedicated next-game screen (mirrors the create flow), shown when the
// winner card's "Start a new game" is tapped. Stateless by design: the
// choices and the fill4 provenance flag live in PlayView, so a
// "Back to results" round-trip keeps whatever was typed.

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
  const uxPass = useFlag("release_ux_pass");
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
            {uxPass && <> · Your partner cuts first.</>}
          </p>
        </>
      ) : (
        <>
          <h1>New game</h1>
          <p className="muted">
            Pick new choices. {uxPass ? "Your partner" : `Player ${other}`} cuts first.
          </p>
        </>
      )}
      <ChoiceForm
        choices={choices}
        busy={busy}
        error={error}
        onSubmit={onSubmit}
        onChoiceChange={onChoiceChange}
        onAddChoice={onAddChoice}
        onRemoveChoice={onRemoveChoice}
        onClearAll={onClearAll}
        submitIcon={Dices}
        submitLabel={busy ? "Starting…" : hub ? "Start game" : "Start new game"}
        header={hub ? null : fillMyFour}
        inputProps={(i) => ({
          placeholder: hub && i === slotIndex ? "Something new?" : `Choice ${i + 1}`,
          pairEntries,
          trackOpts,
          highlight: hub != null && i === slotIndex,
          autoFocus: focusSlot && i === slotIndex,
        })}
        extras={
          <>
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
          </>
        }
      />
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
