import Link from "next/link";
import styles from "./ComingSoon.module.css";

export function ComingSoon({ title, description }: { title: string; description: string }) {
  return <main className={styles.page}>
    <header className={styles.header}><Link href="/forms" className={styles.brand}>form<span>flow</span></Link><Link href="/forms" className={styles.back}>Back to forms</Link></header>
    <section className={styles.card}>
      <div className={styles.mark} aria-hidden="true">✳</div>
      <p className={styles.eyebrow}>WORKSPACE</p>
      <h1>{title}</h1>
      <p>{description}</p>
      <span className={styles.badge}>Coming soon</span>
    </section>
  </main>;
}
