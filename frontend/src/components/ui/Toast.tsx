"use client";

import styles from "./Toast.module.css";

export type ToastTone = "success" | "error" | "info";

export function Toast({ message, tone = "success", onClose, action }: { message: string; tone?: ToastTone; onClose: () => void; action?: { label: string; onClick: () => void } }) {
  return (
    <div className={`${styles.toast} ${styles[tone]}`} role={tone === "error" ? "alert" : "status"}>
      <span>{message}</span>
      {action && <button type="button" className={styles.action} onClick={action.onClick}>{action.label}</button>}
      <button type="button" onClick={onClose} aria-label="Dismiss notification">×</button>
    </div>
  );
}
