import styles from "./Chrome.module.css";

export function ProgressBar({ value, visible = true }: { value: number; visible?: boolean }) {
  return <div className={styles.progressTrack} aria-hidden="true" data-hidden={!visible}>
    <div className={styles.progressFill} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
  </div>;
}

export function OkButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <div className={styles.confirmRow}>
    <button type="button" className={styles.okButton} onClick={onClick}>
      {label}<span aria-hidden="true">✓</span>
    </button>
    <span className={styles.keyHint}>press <strong>Enter</strong> ↵</span>
  </div>;
}

export function NavArrows({ previous, next, previousDisabled, nextDisabled, hidden = false }: {
  previous: () => void;
  next: () => void;
  previousDisabled: boolean;
  nextDisabled: boolean;
  hidden?: boolean;
}) {
  return <nav className={styles.navArrows} aria-label="Question navigation" data-visually-hidden={hidden}>
    <button type="button" title="Previous question" aria-label="Previous question" disabled={previousDisabled} onClick={previous}>⌃</button>
    <button type="button" title="Next question" aria-label="Next question" disabled={nextDisabled} onClick={next}>⌄</button>
  </nav>;
}
