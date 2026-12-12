import type { PlayerField, PlayerScreen } from "@/lib/form-adapter";
import { QuestionField } from "../fields";
import { OkButton } from "../chrome/Chrome";
import styles from "./Screens.module.css";

export function WelcomeScreen({ screen, onStart }: { screen: PlayerScreen; onStart: () => void }) {
  return <section className={`${styles.screen} ${styles.welcome}`} aria-labelledby="welcome-title">
    <div className={styles.column}>
      <h1 id="welcome-title" tabIndex={-1}>{screen.title}</h1>
      {screen.properties?.description && <p className={styles.description}>{screen.properties.description}</p>}
      {screen.properties?.show_button !== false && <OkButton label={screen.properties?.button_text || "Start"} onClick={onStart} />}
    </div>
  </section>;
}

export function QuestionScreen({ field, answer, error, index, count, showLetters, onAnswer, onCommit, onAutoCommit }:
  { field: PlayerField; answer: unknown; error?: string; index: number; count: number; showLetters: boolean;
    onAnswer: (value: unknown) => void; onCommit: () => void; onAutoCommit: (ref: string, value: unknown) => void }) {
  const refToken = new RegExp(`@${field.ref}(?![\\w])`, "g");
  const title = field.title.replace(refToken, typeof answer === "string" || typeof answer === "number" ? String(answer) : "");
  return <section className={styles.screen} aria-labelledby={`${field.ref}-title`}>
    <div className={styles.column}>
      <div className={styles.titleLine}>
        <span className={styles.index} aria-hidden="true">{index + 1}<span>→</span></span>
        <h1 id={`${field.ref}-title`}>{title}{field.validations?.required && <span className={styles.required}> *</span>}</h1>
      </div>
      {field.properties?.description && <p className={styles.description}>{field.properties.description}</p>}
      <div className={`${styles.control} ${error ? styles.invalidControl : ""}`}>
        <QuestionField field={field} value={answer} error={error} showLetters={showLetters} onChange={onAnswer} onAutoCommit={onAutoCommit} />
        {error && ["short_text", "long_text", "email", "number"].includes(field.type) &&
          <p className={styles.error} id={`${field.ref}-error`} role="alert">⚠ {error}</p>}
      </div>
      <OkButton label={index === count - 1 ? "Submit" : "OK"} onClick={onCommit} />
    </div>
  </section>;
}

export function EndingScreen({ screen }: { screen: PlayerScreen }) {
  return <section className={`${styles.screen} ${styles.ending}`} aria-labelledby="ending-title">
    <div className={styles.column}>
      <div className={styles.endingMark} aria-hidden="true">
        <svg viewBox="0 0 72 72" role="presentation"><circle cx="36" cy="36" r="32" /><path d="m22 37 10 10 20-22" /></svg>
      </div>
      <h1 id="ending-title" tabIndex={-1}>{screen.title}</h1>
      {screen.properties?.description && <p className={styles.description}>{screen.properties.description}</p>}
    </div>
  </section>;
}
