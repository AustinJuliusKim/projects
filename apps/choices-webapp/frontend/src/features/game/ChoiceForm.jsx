import React from "react";
import { X, Plus } from "lucide-react";
import ChoiceInput from "@/features/game/ChoiceInput.jsx";
import Button from "@/components/Button.jsx";

// Mirror of backend game.mjs MIN_CHOICES/MAX_CHOICES.
export const MIN_CHOICES = 3;
export const MAX_CHOICES = 8;

// The one choice-list form (create screen + next-game screen): rows of
// ChoiceInput with remove buttons, "Add a choice", Clear all and the submit
// button. Controlled and stateless — callers own the choices array.
//   header      rendered above the rows (e.g. Fill my 4 on create)
//   extras      rendered between "Add a choice" and the error (hub chips etc.)
//   inputProps  (i) => extra ChoiceInput props for row i (placeholder,
//               pairEntries, trackOpts, highlight, autoFocus)
export default function ChoiceForm({
  choices,
  onChoiceChange,
  onAddChoice,
  onRemoveChoice,
  onClearAll,
  onSubmit,
  error,
  busy,
  submitLabel,
  submitIcon,
  header = null,
  extras = null,
  inputProps = () => ({}),
}) {
  return (
    <form onSubmit={onSubmit}>
      {header}
      {choices.map((c, i) => (
        <div className="choice-row" key={i}>
          <ChoiceInput
            placeholder={`Choice ${i + 1}`}
            {...inputProps(i)}
            value={c}
            onChange={(v) => onChoiceChange(i, v)}
          />
          {choices.length > MIN_CHOICES && (
            <button
              type="button"
              className="choice-remove"
              aria-label={`Remove choice ${i + 1}`}
              onClick={() => onRemoveChoice(i)}
            >
              <X size={18} strokeWidth={1.8} aria-hidden="true" />
            </button>
          )}
        </div>
      ))}
      {choices.length < MAX_CHOICES && (
        <Button variant="ghost" type="button" onClick={onAddChoice} icon={Plus}>
          Add a choice
        </Button>
      )}
      {extras}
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
          icon={busy ? undefined : submitIcon}
          disabled={choices.some((c) => !c.trim())}
        >
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
