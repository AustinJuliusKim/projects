import React, { useState } from "react";
import { Dices, ArrowLeft, Lightbulb } from "lucide-react";
import ChoiceForm from "@/features/game/ChoiceForm.jsx";
import FillMyFour, { AI_ENABLED } from "@/features/game/FillMyFour.jsx";
import Button from "@/components/Button.jsx";
import BottomSheet from "@/components/BottomSheet.jsx";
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
  const [ideasOpen, setIdeasOpen] = useState(false);
  // hub (release_replay_loop): { lastWinner, streak, chips, onChip,
  // autoOpened }. Absent = today's "New game" screen.
  const fillMyFour = (
    <FillMyFour
      context="pairing"
      trackOpts={trackOpts}
      request={requestFill}
      onFill={(cs) => {
        onFill(cs);
        setIdeasOpen(false);
      }}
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
          hub && (hub.chips.length > 0 || AI_ENABLED) ? (
            <>
              <button
                type="button"
                className="need-ideas-btn"
                onClick={() => setIdeasOpen(true)}
              >
                <Lightbulb size={18} strokeWidth={1.8} aria-hidden="true" />
                Need ideas?
              </button>
              <BottomSheet
                open={ideasOpen}
                onClose={() => setIdeasOpen(false)}
                labelledBy="need-ideas-title"
              >
                <h2 id="need-ideas-title">Need ideas?</h2>
                {hub.chips.length > 0 && (
                  <div className="usual-suspects">
                    <p className="muted usual-suspects-label">Your usual suspects</p>
                    <div className="usual-suspects-chips">
                      {hub.chips.map((chip) => (
                        <button
                          key={chip.key}
                          type="button"
                          className="chip"
                          onClick={() => {
                            hub.onChip(chip.label);
                            setIdeasOpen(false);
                          }}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="sheet-section">
                  <p className="muted usual-suspects-label">Or let us pick four</p>
                  {fillMyFour}
                </div>
                <Button variant="ghost" type="button" onClick={() => setIdeasOpen(false)}>
                  Done
                </Button>
              </BottomSheet>
            </>
          ) : null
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
