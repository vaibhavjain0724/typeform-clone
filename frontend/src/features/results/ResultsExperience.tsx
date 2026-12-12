"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formApi, formKeys, useForm } from "@/lib/api/forms";
import type { ResponseDetail } from "@/lib/api/types";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { MockFeature, MockLegend } from "@/features/shared/MockFeature";
import styles from "./ResultsExperience.module.css";

export function ResultsExperience({ formId }: { formId: number }) {
  const form = useForm(formId);
  const summary = useQuery({ queryKey: [...formKeys.detail(formId), "summary"], queryFn: () => formApi.summary(formId), enabled: Number.isInteger(formId) && formId > 0 });
  const [pageCursors, setPageCursors] = useState<(string | undefined)[]>([undefined]);
  const [pageIndex, setPageIndex] = useState(0);
  const pageCursor = pageCursors[pageIndex];
  const responses = useQuery({ queryKey: [...formKeys.detail(formId), "responses", pageCursor], queryFn: () => formApi.responses(formId, pageCursor), enabled: Number.isInteger(formId) && formId > 0 });
  const [selected, setSelected] = useState<ResponseDetail | null>(null);
  const [responseError, setResponseError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [activeTab, setActiveTab] = useState<"performance" | "summary" | "responses">("performance");
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (selected) closeButton.current?.focus(); }, [selected]);

  async function openResponse(id: number) {
    setResponseError("");
    try { setSelected(await formApi.response(formId, id)); }
    catch (error) { setResponseError(error instanceof Error ? error.message : "Could not open response"); }
  }

  async function exportResponses() {
    setExporting(true);
    setResponseError("");
    try {
      const { blob, filename } = await formApi.exportResponses(formId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setResponseError(error instanceof Error ? error.message : "Could not export responses");
    } finally {
      setExporting(false);
    }
  }

  if (form.isPending) return <main className={styles.state} role="status">Loading results…</main>;
  if (form.isError) return <main className={styles.state} role="alert"><p>{form.error.message}</p><button onClick={() => void form.refetch()}>Try again</button></main>;
  const title = form.data.title;

  return <main className={styles.page}>
    <header className={styles.header}>
      <div className={styles.breadcrumbs}><Link href="/forms">Forms</Link><span aria-hidden="true">›</span><span>{title}</span></div>
      <nav className={styles.formNav} aria-label="Form sections"><MockLegend /><Link href={`/forms/${formId}/edit`}>Content</Link><Link href="/integrations"><MockFeature>Workflow</MockFeature></Link><Link href="/integrations"><MockFeature>Connect</MockFeature></Link><Link href={`/forms/${formId}/share`}>Share</Link><Link href={`/forms/${formId}/results`} aria-current="page">Results</Link></nav>
      <div className={styles.headerActions}><ThemeToggle /><span className={styles.avatar} aria-label="Default creator">V</span></div>
    </header>
    <nav className={styles.tabs} role="tablist" aria-label="Results views"><button type="button" role="tab" disabled title="Smart Insights is a mock feature"><MockFeature>Smart Insights</MockFeature></button><button type="button" role="tab" aria-selected={activeTab === "performance"} onClick={() => setActiveTab("performance")}>Form performance</button><button type="button" role="tab" aria-selected={activeTab === "summary"} onClick={() => setActiveTab("summary")}>Response summary</button><button type="button" role="tab" aria-selected={activeTab === "responses"} onClick={() => setActiveTab("responses")}>Responses [{form.data.response_count}]</button></nav>
    <div className={styles.content}>
      {summary.isError && <p role="alert" className={styles.error}>{summary.error.message}</p>}
      {activeTab === "performance" && <><h2 className={styles.performanceHeading}>Form performance</h2><p className={styles.performanceSubheading}>Key metrics that show how your form is doing.</p><div className={styles.performanceFilters}><button type="button" disabled title="Date filtering is a mock feature">▦&nbsp; <MockFeature>All time</MockFeature>&nbsp;⌄</button><button type="button" disabled title="Device filtering is a mock feature">▣&nbsp; <MockFeature>All devices</MockFeature>&nbsp;⌄</button></div><h3 className={styles.glanceHeading}>At a glance</h3><div className={styles.metrics} aria-label="Form performance metrics">
        <article className={styles.metric}><span><MockFeature>Views</MockFeature></span><strong>—</strong></article>
        <article className={styles.metric}><span>Starts</span><strong>{summary.data?.starts ?? "—"}</strong></article>
        <article className={styles.metric}><span>Submissions</span><strong>{summary.data?.completions ?? form.data.response_count}</strong></article>
        <article className={styles.metric}><span>Completion rate</span><strong>{summary.data ? `${summary.data.completion_rate.toFixed(1)}%` : "—"}</strong></article>
        <article className={styles.metric}><span><MockFeature>Time to complete</MockFeature></span><strong>—</strong></article>
      </div><section className={styles.dropoffPanel}><div><h2>Completion overview</h2><p>Review starts, submissions, and drop-offs. <MockFeature>Question-level drop-off analysis</MockFeature> is not implemented.</p>{summary.data && <p className={styles.dropoffCounts}>{summary.data.starts} starts <span>↓</span> {summary.data.completions} submissions · {summary.data.dropoffs} drop-offs</p>}<button type="button" className={styles.learnMore} onClick={() => setActiveTab("summary")}>Learn more</button></div><div className={styles.funnel} aria-label="Completion funnel"><span>Form started <b>{summary.data?.starts ?? "—"}</b></span><i /><span>Form completed <b>{summary.data?.completions ?? "—"}</b></span></div></section><p className={styles.secondaryStats}>{summary.data?.questions.length ?? form.data.questions.length} questions <span aria-hidden="true">·</span> {summary.data?.questions.reduce((total, question) => total + question.answered, 0) ?? 0} answers recorded</p></>}
      {activeTab === "responses" && <section className={styles.resultsSection}>
        <div className={styles.sectionHeading}><div><h2>Responses</h2><p>Individual submissions to your form</p></div><div className={styles.responseActions}><button className={styles.refresh} onClick={() => { void summary.refetch(); void responses.refetch(); }}>Refresh</button><button className={styles.exportButton} onClick={() => void exportResponses()} disabled={exporting}>{exporting ? "Preparing CSV…" : "↓  Export CSV"}</button></div></div>
        {responses.isPending ? <p className={styles.empty}>Loading responses…</p> : responses.isError ? <div className={styles.empty} role="alert"><p>{responses.error.message}</p><button onClick={() => void responses.refetch()}>Try again</button></div> : responses.data.items.length === 0 ? <div className={styles.empty}><span aria-hidden="true">◌</span><h3>No responses yet</h3><p>Share your published form to start collecting responses.</p></div> : <div className={styles.responseTableWrap}><table className={styles.table}><thead><tr><th>Response</th><th>Submitted</th>{form.data.questions.map((question) => <th key={question.id}>{question.title}</th>)}<th aria-label="Open"></th></tr></thead><tbody>{responses.data.items.map((item, index) => <tr key={item.id}><td><button className={styles.responseLink} onClick={() => void openResponse(item.id)}>Response {pageIndex * 25 + responses.data!.items.length - index}</button></td><td>{new Date(item.completed_at).toLocaleString()}</td>{form.data.questions.map((question) => <td key={question.id}>{displayQuestionAnswer(question, item.answers[String(question.id)])}</td>)}<td><button className={styles.openButton} aria-label={`View response ${item.id}`} onClick={() => void openResponse(item.id)}>→</button></td></tr>)}</tbody></table></div>}
        {(pageIndex > 0 || responses.data?.next_cursor) && <div className={styles.pagination}><button className={styles.moreButton} disabled={pageIndex === 0} onClick={() => setPageIndex((index) => Math.max(0, index - 1))}>Previous</button><span>Page {pageIndex + 1}</span><button className={styles.moreButton} disabled={!responses.data?.next_cursor} onClick={() => { if (!responses.data?.next_cursor) return; setPageCursors((cursors) => [...cursors.slice(0, pageIndex + 1), responses.data!.next_cursor!]); setPageIndex((index) => index + 1); }}>Next</button></div>}
      </section>}
      {activeTab === "summary" && <section className={styles.statsSection}><h2>Response summary</h2><p className={styles.performanceSubheading}>A question-by-question view of collected answers.</p>{summary.isPending ? <p>Calculating summary…</p> : summary.data?.questions.length ? <div className={styles.statsGrid}>{summary.data.questions.map((question) => <article className={styles.statCard} key={question.question_id}><p className={styles.questionType}>{question.type.replaceAll("_", " ")}</p><h3>{question.title}</h3><p className={styles.answered}>{question.answered} answers</p>{question.average !== null && <p className={styles.average}>{question.type === "rating" ? "Average rating" : "Average value"} <strong>{question.average.toFixed(1)}</strong></p>}{question.buckets.length > 0 && <div className={styles.buckets}>{question.buckets.map((bucket) => <div className={styles.bucket} key={bucket.key}><span>{bucket.label}</span><div className={styles.track}><i style={{ width: `${Math.min(100, bucket.pct)}%` }} /></div><small>{bucket.count} · {bucket.pct}%</small></div>)}</div>}{question.recent.length > 0 && <div className={styles.recentAnswers}><strong>Recent answers</strong>{question.recent.map((answer, index) => <p key={`${question.question_id}-${index}`}>{formatAnswer(answer)}</p>)}</div>}</article>)}</div> : <p className={styles.noStats}>Question summaries will appear when people submit responses.</p>}</section>}
    </div>
    {responseError && <div className={styles.notice} role="alert">{responseError}<button onClick={() => setResponseError("")}>Dismiss</button></div>}
    {selected && <div className={styles.drawerBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><aside className={styles.drawer} role="dialog" aria-modal="true" aria-labelledby="response-heading" onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); setSelected(null); } else if (event.key === "Tab") { const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled]),a[href],input:not([disabled]),[tabindex='-1']")); const first = items[0]; const last = items[items.length - 1]; if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); } } }}><header><div><p>SUBMISSION</p><h2 id="response-heading">Response {selected.id}</h2></div><button ref={closeButton} aria-label="Close response" onClick={() => setSelected(null)}>×</button></header><p className={styles.submitted}>Submitted {new Date(selected.completed_at).toLocaleString()} · Version {selected.version}</p><div className={styles.answerList}>{selected.snapshot.questions.map((question) => <article key={question.id}><h3>{question.title}</h3><p>{displayQuestionAnswer(question, selected.answers[String(question.id)])}</p></article>)}</div></aside></div>}
  </main>;
}

function formatAnswer(value: unknown): string {
  if (value === undefined || value === null || value === "") return "No answer";
  if (Array.isArray(value)) return value.map(formatAnswer).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function displayQuestionAnswer(question: { type: string; config: Record<string, unknown> }, value: unknown): string {
  if (value === undefined || value === null || value === "") return "No answer";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const choices = Array.isArray(question.config.choices) ? question.config.choices : [];
  const label = (ref: unknown) => {
    const match = choices.find((item) => item && typeof item === "object" && "id" in item && item.id === ref);
    return match && typeof match === "object" && "label" in match && typeof match.label === "string" ? match.label : String(ref);
  };
  if (Array.isArray(value)) return value.map(label).join(", ");
  if (typeof value === "object" && "other" in value) return String(value.other);
  if (question.type === "multiple_choice" || question.type === "dropdown") return label(value);
  return formatAnswer(value);
}
