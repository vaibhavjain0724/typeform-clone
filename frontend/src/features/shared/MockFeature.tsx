import type { ReactNode } from "react";
import styles from "./MockFeature.module.css";

export function MockFeature({ children }: { children: ReactNode }) {
  return <span className={styles.feature} title="Mock feature">{children}</span>;
}

export function MockLegend() {
  return <span className={styles.legend}><MockFeature>Underlined</MockFeature> = mock only</span>;
}
