"use client";

import type { Question } from "@/lib/api/types";
import styles from "./Builder.module.css";

export function SettingsPanel({ question, onPatch }: { question: Question | null; onPatch: (patch: Partial<Question>) => void }) {
  if (!question) return <aside className={styles.rightPane}><div className={styles.paneHeading}>Question settings</div><p className={styles.noSelection}>Select a question to edit its settings.</p></aside>;
  const config = question.config;
  const choices = Array.isArray(config.choices) ? config.choices : [];
  const numeric = (key: string) => typeof config[key] === "number" ? String(config[key]) : "";

  return <aside className={styles.rightPane} aria-label="Question settings">
    <div className={styles.paneHeading}>Question settings</div>
    <label className={styles.toggleRow}>
      <span><strong>Required</strong><small>Respondents must answer this question</small></span>
      <input type="checkbox" checked={question.required} onChange={(event) => onPatch({ required: event.target.checked })} />
    </label>
    <label className={styles.settingField}>
      <span>Description</span>
      <textarea value={question.description ?? ""} maxLength={1000} rows={3} placeholder="Add a helpful description"
        onChange={(event) => onPatch({ description: event.target.value || null })} />
    </label>
    {question.type === "number" && <div className={styles.settingGroup}>
      <p className={styles.settingLabel}>Number range</p>
      <div className={styles.rangeFields}>
        <label>Minimum<input type="number" value={numeric("min")} onChange={(event) => onPatch({ config: { ...config, min: event.target.value === "" ? undefined : Number(event.target.value) } })} /></label>
        <label>Maximum<input type="number" value={numeric("max")} onChange={(event) => onPatch({ config: { ...config, max: event.target.value === "" ? undefined : Number(event.target.value) } })} /></label>
      </div>
    </div>}
    {question.type === "rating" && <label className={styles.settingField}>
      <span>Scale length</span>
      <select value={Number(config.scale ?? 5)} onChange={(event) => onPatch({ config: { ...config, scale: Number(event.target.value) } })}>
        {[3, 4, 5, 6, 7, 8, 9, 10].map((scale) => <option key={scale} value={scale}>{scale} points</option>)}
      </select>
    </label>}
    {(question.type === "short_text" || question.type === "long_text") && <label className={styles.settingField}>
      <span>Maximum characters</span>
      <input type="number" min={1} max={question.type === "short_text" ? 500 : 5000} value={numeric("maxLength")}
        onChange={(event) => onPatch({ config: { ...config, maxLength: event.target.value ? Number(event.target.value) : undefined } })} />
    </label>}
    {question.type === "multiple_choice" && <div className={styles.settingGroup}>
      <label className={styles.checkRow}><input type="checkbox" checked={config.multiple === true} onChange={(event) => onPatch({ config: { ...config, multiple: event.target.checked } })} /> Allow multiple selections</label>
      <label className={styles.checkRow}><input type="checkbox" checked={config.allowOther === true} onChange={(event) => onPatch({ config: { ...config, allowOther: event.target.checked } })} /> Add an “Other” option</label>
    </div>}
    {(question.type === "multiple_choice" || question.type === "dropdown") && <p className={styles.optionsCount}>{choices.length} of 50 options</p>}
    <div className={styles.settingsFooter}>
      <span>Question {question.position + 1}</span>
      <span className={styles.typePill}>{question.type.replaceAll("_", " ")}</span>
    </div>
  </aside>;
}
