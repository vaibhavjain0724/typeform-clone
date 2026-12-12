"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PlayerField } from "@/lib/form-adapter";
import styles from "./Controls.module.css";

export interface RespondProps {
  field: PlayerField;
  value: unknown;
  error?: string;
  showLetters: boolean;
  onChange: (value: unknown) => void;
  onAutoCommit: (ref: string, value: unknown) => void;
}

export function TextControl({ field, value, error, onChange, multiline = false, inputType = "text" }: RespondProps & { multiline?: boolean; inputType?: string }) {
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const describedBy = error ? `${field.ref}-error` : undefined;
  return (
    <div className={styles.textControl}>
      {multiline ? (
        <textarea ref={inputRef as React.RefObject<HTMLTextAreaElement>} rows={1} maxLength={field.validations?.max_length ?? 5000} value={typeof value === "string" ? value : ""}
          placeholder="Type your answer here…" aria-label={field.title} aria-invalid={Boolean(error)} aria-describedby={describedBy}
          onChange={(event) => { event.currentTarget.style.height = "auto"; event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, window.innerHeight * 0.4)}px`; onChange(event.target.value); }} />
      ) : (
        <input ref={inputRef as React.RefObject<HTMLInputElement>} type={inputType} inputMode={inputType === "number" ? "numeric" : inputType === "email" ? "email" : undefined}
          maxLength={inputType === "number" ? undefined : field.validations?.max_length ?? (inputType === "email" ? 254 : 500)}
          min={inputType === "number" ? Math.max(0, field.validations?.min ?? 0) : undefined} max={inputType === "number" ? Math.min(999999999999999, field.validations?.max ?? 999999999999999) : undefined} step={inputType === "number" ? 1 : undefined}
          value={typeof value === "string" || typeof value === "number" ? String(value) : ""}
          placeholder="Type your answer here…" aria-label={field.title} aria-invalid={Boolean(error)} aria-describedby={describedBy}
          autoComplete={inputType === "email" ? "email" : "off"}
          onChange={(event) => onChange(event.target.value)} />
      )}
      {multiline && <p className={styles.longHint}>Shift ↵ to make a line break</p>}
    </div>
  );
}

export function MultipleChoiceControl({ field, value, error, showLetters, onChange, onAutoCommit }: RespondProps) {
  const choices = useMemo(() => field.properties?.choices ?? [], [field.properties?.choices]);
  const multiple = field.properties?.allow_multiple_selection ?? false;
  const selected = Array.isArray(value) ? value as string[] : typeof value === "string" ? [value] : [];
  const otherValue = typeof value === "object" && value !== null && "other" in value ? String((value as { other: unknown }).other) : "";
  const otherSelected = typeof value === "object" && value !== null && "other" in value;
  const otherInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (otherSelected) otherInput.current?.focus(); }, [otherSelected]);

  const select = (ref: string) => {
    if (multiple) {
      onChange(selected.includes(ref) ? selected.filter((item) => item !== ref) : [...selected, ref]);
      return;
    }
    onChange(ref);
    onAutoCommit(field.ref, ref);
  };
  return (
    <div className={styles.choiceGroup} role={multiple ? "group" : "radiogroup"} aria-label={field.title} aria-describedby={error ? `${field.ref}-error` : undefined}>
      {multiple && <p className={styles.choiceHint}>Choose as many as you like</p>}
      <div className={styles.choiceList}>
        {choices.map((choice, index) => {
          const active = selected.includes(choice.ref);
          return <button key={choice.ref} type="button" role={multiple ? "checkbox" : "radio"} aria-checked={active}
            className={`${styles.choice} ${active ? styles.selected : ""}`} onClick={() => select(choice.ref)}>
            <span className={styles.badge} aria-hidden="true">{active ? "✓" : showLetters ? String.fromCharCode(65 + index) : ""}</span>
            <span>{choice.label}</span>
          </button>;
        })}
        {field.properties?.allow_other_choice && <div className={`${styles.choice} ${otherSelected ? styles.selected : ""}`}>
          <button type="button" className={styles.otherToggle} onClick={() => onChange({ other: otherValue })} aria-pressed={otherSelected}>
            <span className={styles.badge} aria-hidden="true">{otherSelected ? "✓" : showLetters ? String.fromCharCode(65 + choices.length) : ""}</span>
            Other
          </button>
          {otherSelected && <input ref={otherInput} value={otherValue} aria-label="Other answer" onChange={(event) => onChange({ other: event.target.value })} />}
        </div>}
      </div>
      {error && <p className={styles.error} id={`${field.ref}-error`} role="alert">⚠ {error}</p>}
      <span className={styles.srOnly}>{multiple ? "Choose as many as you like." : "Choose one. Use Tab and arrow keys to move between options."}</span>
    </div>
  );
}

export function YesNoControl({ field, value, error, onChange, onAutoCommit }: RespondProps) {
  return <div className={styles.choiceGroup} role="radiogroup" aria-label={field.title} aria-describedby={error ? `${field.ref}-error` : undefined}>
    <div className={`${styles.choiceList} ${styles.yesNo}`}>
      {([true, false] as const).map((answer, index) => <button key={String(answer)} type="button" role="radio" aria-checked={value === answer}
        className={`${styles.choice} ${value === answer ? styles.selected : ""}`} onClick={() => { onChange(answer); onAutoCommit(field.ref, answer); }}>
        <span className={styles.badge} aria-hidden="true">{index === 0 ? "Y" : "N"}</span>{answer ? "Yes" : "No"}
      </button>)}
    </div>
    {error && <p className={styles.error} id={`${field.ref}-error`} role="alert">⚠ {error}</p>}
  </div>;
}

export function RatingControl({ field, value, error, onChange, onAutoCommit }: RespondProps) {
  const scale = field.properties?.steps ?? 5;
  return <div className={styles.ratingWrap}>
    <div className={styles.rating} role="radiogroup" aria-label={field.title} aria-describedby={error ? `${field.ref}-error` : undefined}>
      {Array.from({ length: scale }, (_, index) => index + 1).map((rating) => <button key={rating} type="button" role="radio"
        aria-checked={value === rating} className={`${styles.ratingButton} ${value === rating ? styles.ratingSelected : ""}`}
        onClick={() => { onChange(rating); onAutoCommit(field.ref, rating); }}>{rating}</button>)}
    </div>
    <div className={styles.ratingLabels}><span>Not likely</span><span>Very likely</span></div>
    {error && <p className={styles.error} id={`${field.ref}-error`} role="alert">⚠ {error}</p>}
  </div>;
}

export function DropdownControl({ field, value, error, onChange }: RespondProps) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const choices = useMemo(() => field.properties?.choices ?? [], [field.properties?.choices]);
  const selected = choices.find((choice) => choice.ref === value);
  const filtered = useMemo(() => choices.filter((choice) => choice.label.toLowerCase().includes(search.toLowerCase())), [choices, search]);
  return <div className={styles.dropdown}>
    <input role="combobox" aria-expanded={open} aria-controls={`${field.ref}-options`} aria-activedescendant={open && filtered[activeIndex] ? `${field.ref}-option-${activeIndex}` : undefined} aria-label={field.title} aria-invalid={Boolean(error)} aria-describedby={error ? `${field.ref}-error` : undefined}
      placeholder="Type or select an option" value={open ? search : selected?.label ?? ""}
      onFocus={() => setOpen(true)} onChange={(event) => { setSearch(event.target.value); setActiveIndex(0); setOpen(true); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); }
        else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault(); event.stopPropagation(); setOpen(true);
          const delta = event.key === "ArrowDown" ? 1 : -1;
          setActiveIndex((index) => Math.max(0, Math.min(filtered.length - 1, index + delta)));
        } else if (event.key === "Enter" && open && filtered[activeIndex]) {
          event.preventDefault(); event.stopPropagation();
          onChange(filtered[activeIndex]!.ref); setSearch(""); setOpen(false);
        }
      }} />
    {open && <ul id={`${field.ref}-options`} role="listbox" className={styles.dropdownList} data-scrollable="true">
      {filtered.length ? filtered.map((choice, index) => <li key={choice.ref}><button id={`${field.ref}-option-${index}`} type="button" role="option" aria-selected={value === choice.ref} data-active={activeIndex === index}
        onMouseEnter={() => setActiveIndex(index)} onClick={() => { onChange(choice.ref); setSearch(""); setOpen(false); }}>{choice.label}</button></li>) : <li className={styles.noOptions}>No suggestions found</li>}
    </ul>}
    {error && <p className={styles.error} id={`${field.ref}-error`} role="alert">⚠ {error}</p>}
  </div>;
}

