"use client";

import type { Question } from "@/lib/api/types";
import styles from "./Builder.module.css";

type PatchQuestion = (patch: Partial<Question>) => void;

export function QuestionEditor({ question, onPatch, onDelete }: {
  question: Question; onPatch: PatchQuestion; onDelete: () => void;
}) {
  const config = question.config;
  const choices = Array.isArray(config.choices) ? config.choices as { id: string; label: string }[] : [];

  function updateChoice(index: number, patch: Partial<{ id: string; label: string }>) {
    const next = choices.map((choice, choiceIndex) => choiceIndex === index ? { ...choice, ...patch } : choice);
    onPatch({ config: { ...config, choices: next } });
  }
  function moveChoice(index: number, to: number) {
    if (to < 0 || to >= choices.length) return;
    const next = [...choices];
    const [choice] = next.splice(index, 1);
    next.splice(to, 0, choice!);
    onPatch({ config: { ...config, choices: next } });
  }

  return <section className={styles.canvas} aria-label="Question editing canvas">
    <div className={styles.questionCanvasCard}>
      <div className={styles.inlineQuestionHeading}>
        <span className={styles.canvasIndex}>{question.position + 1} <span aria-hidden="true">→</span></span>
        <input aria-label="Question title" className={styles.questionTitleInput} value={question.title}
          onChange={(event) => onPatch({ title: event.target.value })} placeholder="Type your question" maxLength={200} />
        {question.required && <span className={styles.requiredStar} aria-label="Required">*</span>}
      </div>
      {question.description && <p className={styles.canvasDescription}>{question.description}</p>}
      <div className={styles.previewControl}>
        {question.type === "short_text" || question.type === "email" || question.type === "number" ?
          <input disabled placeholder="Type your answer here…" /> : null}
        {question.type === "long_text" && <textarea disabled placeholder="Type your answer here…" rows={2} />}
        {question.type === "multiple_choice" || question.type === "dropdown" ? (
          <div className={styles.choiceEditor}>
            {choices.map((choice, index) => <div className={styles.choiceEditBlock} key={choice.id}>
              <div className={styles.choiceEditRow}>
                <span className={styles.choiceLetter}>{String.fromCharCode(65 + index)}</span>
                <input aria-label={`Option ${index + 1}`} value={choice.label} maxLength={200}
                  onChange={(event) => updateChoice(index, { label: event.target.value })} />
                <div className={styles.choiceReorderActions}>
                  <button type="button" aria-label={`Move option ${index + 1} up`} onClick={() => moveChoice(index, index - 1)}>↑</button>
                  <button type="button" aria-label={`Move option ${index + 1} down`} onClick={() => moveChoice(index, index + 1)}>↓</button>
                </div>
              </div>
              <button type="button" className={styles.removeOption} disabled={choices.length <= 1}
                onClick={() => onPatch({ config: { ...config, choices: choices.filter((_, i) => i !== index) } })}>
                Remove option
              </button>
            </div>)}
            <button type="button" className={styles.addOption} disabled={choices.length >= 50}
              onClick={() => onPatch({ config: { ...config, choices: [...choices, { id: crypto.randomUUID(), label: `Option ${choices.length + 1}` }] } })}>＋ Add option</button>
          </div>
        ) : null}
        {question.type === "yes_no" && <div className={styles.previewYesNo}><span>Yes</span><span>No</span></div>}
        {question.type === "rating" && <div className={styles.previewRating}>{Array.from({ length: Number(config.scale ?? 5) }, (_, index) => <span key={index}>{index + 1}</span>)}</div>}
      </div>
    </div>
    <div className={styles.canvasFooter}>
      <p className={styles.canvasHint}>Changes save automatically as you work.</p>
      <button type="button" className={styles.canvasDeleteAction} onClick={onDelete}>Delete question</button>
    </div>
  </section>;
}
