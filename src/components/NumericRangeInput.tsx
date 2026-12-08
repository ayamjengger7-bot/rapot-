import React, { useEffect, useState } from 'react';

interface NumericRangeInputProps {
  id: string;
  value: number;
  min: number;
  max: number;
  onCommit: (nextValue: number) => void;
  onBlurReconcile?: (finalValue: number) => void;
  className?: string;
  'aria-label'?: string;
}

/**
 * Controlled-friendly numeric input that lets the user freely backspace, clear,
 * and type multi-digit numbers (including on mobile Chrome) without snapping or
 * clamping mid-keystroke. Reconciles bounds cleanly on blur / Enter.
 */
export const NumericRangeInput: React.FC<NumericRangeInputProps> = ({
  id,
  value,
  min,
  max,
  onCommit,
  onBlurReconcile,
  className = '',
  'aria-label': ariaLabel,
}) => {
  const [draft, setDraft] = useState<string>(() => String(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value));
    }
  }, [value, isFocused]);

  const commitFinal = () => {
    const trimmed = draft.trim();
    if (trimmed === '') {
      setDraft(String(value));
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isNaN(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, Math.round(parsed)));
    setDraft(String(clamped));
    onCommit(clamped);
    if (onBlurReconcile) {
      onBlurReconcile(clamped);
    }
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      aria-label={ariaLabel}
      value={draft}
      onFocus={(e) => {
        setIsFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d]/g, '');
        setDraft(raw);
        if (raw !== '') {
          const parsed = Number(raw);
          if (!Number.isNaN(parsed) && parsed >= min && parsed <= max) {
            onCommit(parsed);
          }
        }
      }}
      onBlur={() => {
        setIsFocused(false);
        commitFinal();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
};
