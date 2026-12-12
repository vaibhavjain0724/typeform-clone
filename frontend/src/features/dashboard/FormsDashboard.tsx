"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/client";
import { formApi, formKeys, useCreateForm, useForms } from "@/lib/api/forms";
import type { FormSummary } from "@/lib/api/types";
import { Modal } from "@/components/ui/Modal";
import { Toast, type ToastTone } from "@/components/ui/Toast";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { MockFeature, MockLegend } from "@/features/shared/MockFeature";
import styles from "./FormsDashboard.module.css";

type Dialog = { kind: "rename" | "delete" | "share"; form: FormSummary; value?: string } | null;

function readableDate(value: string) {
  const date = new Date(value.replace(" ", "T") + (value.endsWith("Z") ? "" : "Z"));
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
}

export function FormsDashboard() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"updated" | "created" | "responses">("created");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [actionMenuId, setActionMenuId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: ToastTone } | null>(null);
  const params = useMemo(() => ({ q: search || undefined, sort }), [search, sort]);
  const formsQuery = useForms(params);
  const create = useCreateForm();
  const forms = formsQuery.data?.items ?? [];
  const totalResponses = forms.reduce((count, item) => count + item.response_count, 0);

  async function runAction(action: () => Promise<unknown>, success: string) {
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: formKeys.all });
      setToast({ message: success, tone: "success" });
      return true;
    } catch (error) {
      setToast({ message: error instanceof Error ? error.message : "Something went wrong", tone: "error" });
      return false;
    }
  }

  async function createForm() {
    try {
      const form = await create.mutateAsync({ title: "Untitled form" });
      router.push(`/forms/${form.id}/edit`);
    } catch (error) {
      setToast({ message: error instanceof Error ? error.message : "Could not create form", tone: "error" });
    }
  }

  async function confirmDialog() {
    if (!dialog) return;
    const { form } = dialog;
    if (dialog.kind === "rename") {
      const done = await runAction(() => formApi.update(form.id, { title: dialog.value?.trim() }), "Form renamed");
      if (done) setDialog(null);
    } else if (dialog.kind === "delete") {
      const done = await runAction(() => formApi.remove(form.id), "Form deleted");
      if (done) setDialog(null);
    } else if (dialog.kind === "share" && dialog.value) {
      try {
        await navigator.clipboard.writeText(dialog.value);
        setToast({ message: "Link copied", tone: "success" });
      } catch {
        setToast({ message: "Select and copy the link", tone: "info" });
      }
    }
  }

  async function togglePublish(form: FormSummary) {
    try {
      if (form.status === "published") {
        await runAction(() => formApi.unpublish(form.id), "Form unpublished");
      } else {
        const published = await formApi.publish(form.id);
        await queryClient.invalidateQueries({ queryKey: formKeys.all });
        setDialog({ kind: "share", form, value: published.public_url });
      }
    } catch (error) {
      setToast({ message: error instanceof ApiError ? error.message : "Could not publish form", tone: "error" });
    }
  }

  return (
    <main className={styles.shell}>
      <header className={styles.topbar}>
        <Link href="/forms" className={styles.brand}><span aria-hidden="true" className={styles.brandMark}>▮</span><span>typeformCLONE</span></Link>
        <span className={styles.workspaceName}><MockFeature>mr.vjain2005&nbsp;⌄</MockFeature></span>
        <nav className={styles.productNav} aria-label="Workspace sections">
          <MockLegend />
          <Link href="/forms" aria-current="page">▤&nbsp; Forms</Link><Link href="/team">♧&nbsp; <MockFeature>Contacts</MockFeature></Link>
          <Link href="/integrations">♧&nbsp; <MockFeature>Automations</MockFeature></Link><Link href="/insights">⌁&nbsp; <MockFeature>Insights</MockFeature></Link>
          <Link href="/pages">▧&nbsp; <MockFeature>Pages</MockFeature></Link><Link href="/integrations">⌕&nbsp; <MockFeature>Research Flow</MockFeature></Link>
        </nav>
        <div className={styles.topbarActions}><Link href="/integrations">⊞&nbsp; <MockFeature>Integrations</MockFeature></Link><Link href="/team">♙&nbsp; <MockFeature>Brand kit</MockFeature></Link><button type="button" className={styles.plansButton} disabled title="Plans are a placeholder"><MockFeature>View plans</MockFeature></button></div>
        <ThemeToggle />
        <div className={styles.avatar} aria-label="Default creator">V</div>
      </header>
      <div className={styles.workspaceLayout}>
        <aside className={styles.sidebar} aria-label="Workspace navigation">
          <button className={styles.sidebarCreate} onClick={createForm} disabled={create.isPending}>＋&nbsp; Create form</button>
          <label className={styles.searchBox}><span aria-hidden="true">⌕</span><span className={styles.visuallyHidden}>Search forms</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search" /></label>
          <div className={styles.workspaceSideHeading}><span>▱&nbsp; <MockFeature>Workspaces</MockFeature></span><button type="button" aria-label="Add workspace (mock)" title="Adding workspaces is a placeholder" disabled><MockFeature>＋</MockFeature></button></div>
          <p className={styles.sidebarLabel}>Private <span aria-hidden="true">⌃</span></p>
          <nav className={styles.workspaceNav} aria-label="Workspace features">
            <Link href="/forms" aria-current="page"><span aria-hidden="true">▱</span> My workspace <small>{forms.length}</small></Link>
          </nav>
          <div className={styles.sidebarQuota}><span>Responses collected</span><strong>{totalResponses} <small>total</small></strong><button type="button" disabled title="Response limits and plan upgrades are placeholders"><MockFeature>Response limit</MockFeature></button></div>
        </aside>
      <div className={styles.content}>
        <div className={styles.headingRow}>
          <div>
            <h1>My workspace <button type="button" aria-label="Workspace options (mock)" title="Workspace settings are a placeholder" disabled><MockFeature>···</MockFeature></button></h1>
            <p className={styles.subtitle}>♙&nbsp; <MockFeature>Invite</MockFeature></p>
          </div>
          <div className={styles.workspaceControls}><button className={styles.mobileCreate} onClick={createForm} disabled={create.isPending}>＋ Create form</button><label>▦&nbsp; <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="created">Date created</option><option value="updated">Date updated</option><option value="responses">Responses</option></select></label><button type="button" aria-pressed="true">☰&nbsp; List</button><button type="button" aria-label="Grid view (mock)" title="Grid view is a mock feature" disabled>▦&nbsp; <MockFeature>Grid</MockFeature></button></div>
        </div>

        <section className={styles.formColumns} aria-hidden="true"><span></span><span><MockFeature>Contacts</MockFeature></span><span>Responses</span><span><MockFeature>Completed</MockFeature></span><span>Updated</span><span><MockFeature>Integrations</MockFeature></span><span></span></section>
        <section className={styles.toolbar} aria-label="Search and sort forms">
          <label className={styles.searchBox}>
            <span aria-hidden="true">⌕</span>
            <span className={styles.visuallyHidden}>Search forms</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search your forms" />
          </label>
          <label className={styles.sortBox}>
            <span>Sort by</span>
            <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
              <option value="updated">Recently updated</option>
              <option value="created">Recently created</option>
              <option value="responses">Most responses</option>
            </select>
          </label>
        </section>

        {formsQuery.isPending ? (
          <div className={styles.loading} role="status">Loading your forms…</div>
        ) : formsQuery.isError ? (
          <section className={styles.stateCard} role="alert">
            <h2>We couldn’t load your forms</h2>
            <p>{formsQuery.error.message}</p>
            <button className={styles.secondaryButton} onClick={() => void formsQuery.refetch()}>Try again</button>
          </section>
        ) : forms.length === 0 ? (
          <section className={styles.emptyState}>
            <div className={styles.emptyMark} aria-hidden="true">✳</div>
            <h2>{search ? "No forms found" : "Start with a blank form"}</h2>
            <p>{search ? "Try a different search." : "Your next great question starts here."}</p>
            {!search && <button className={styles.primaryButton} onClick={createForm}>Create your first form</button>}
          </section>
        ) : (
          <section className={styles.formGrid} aria-label="Your forms" onClick={() => setActionMenuId(null)}>
            {forms.map((form) => (
              <article className={`${styles.formCard} ${actionMenuId === form.id ? styles.menuOpen : ""}`} key={form.id}>
                <span className={styles.formTile} aria-hidden="true">▰</span>
                <div className={styles.cardHeader}>
                  <button className={styles.moreButton} aria-label={`Actions for ${form.title}`} aria-haspopup="menu" aria-expanded={actionMenuId === form.id} onClick={(event) => { event.stopPropagation(); setActionMenuId((id) => id === form.id ? null : form.id); }}>•••</button>
                </div>
                <div className={styles.formTitleCell}><Link className={styles.formTitle} href={`/forms/${form.id}/edit`}>{form.title}</Link><span className={`${styles.status} ${form.status === "published" ? styles.published : ""}`}><span className={styles.statusDot} />{form.status}</span></div>
                <span className={styles.contactState}>—</span>
                <span className={styles.rowStat}>{form.response_count || "—"}</span>
                <span className={styles.rowStat}>—</span>
                <span className={styles.rowDate}>{readableDate(form.updated_at)}</span>
                <span className={styles.integrationIcon} aria-hidden="true">⊞</span>
                <div className={styles.cardMeta}>
                  <span>{form.response_count} {form.response_count === 1 ? "response" : "responses"}</span>
                  <span>Updated {readableDate(form.updated_at)}</span>
                </div>
                {actionMenuId === form.id && <div className={styles.cardActions} role="menu" aria-label={`${form.title} actions`} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") setActionMenuId(null); }}>
                  <Link role="menuitem" href={`/forms/${form.id}/edit`} className={styles.openButton} onClick={() => setActionMenuId(null)}>Edit form <span aria-hidden="true">↗</span></Link>
                  <button role="menuitem" className={styles.iconButton} onClick={() => { setDialog({ kind: "rename", form, value: form.title }); setActionMenuId(null); }}>Rename</button>
                  <button role="menuitem" className={styles.iconButton} onClick={() => { void togglePublish(form); setActionMenuId(null); }} aria-label={form.status === "published" ? "Unpublish form" : "Publish form"}>
                    {form.status === "published" ? "Unpublish" : "Publish"}
                  </button>
                  <button role="menuitem" className={styles.iconButton} onClick={() => { void runAction(() => formApi.duplicate(form.id), "Form duplicated"); setActionMenuId(null); }} aria-label="Duplicate form">Duplicate</button>
                  <Link role="menuitem" href={`/forms/${form.id}/results`} className={styles.iconButton} onClick={() => setActionMenuId(null)}>Results</Link>
                  {form.status === "published" && form.slug && <button role="menuitem" className={styles.iconButton} onClick={() => { setDialog({ kind: "share", form, value: `${window.location.origin}/f/${form.slug}` }); setActionMenuId(null); }}>Share</button>}
                  <button role="menuitem" className={styles.deleteButton} onClick={() => { setDialog({ kind: "delete", form }); setActionMenuId(null); }} aria-label="Delete form">Delete</button>
                </div>}
              </article>
            ))}
          </section>
        )}
      </div>
      </div>
      {dialog?.kind === "rename" && <Modal title="Rename this form" onClose={() => setDialog(null)}>
        <p className={styles.dialogCopy}>Give your form a name people will recognize.</p>
        <input className={styles.dialogInput} autoFocus maxLength={200} value={dialog.value ?? ""}
          onChange={(event) => setDialog({ ...dialog, value: event.target.value })} onKeyDown={(event) => { if (event.key === "Enter") void confirmDialog(); }} />
        <div className={styles.dialogActions}><button className={styles.secondaryButton} onClick={() => setDialog(null)}>Cancel</button><button className={styles.primaryButton} onClick={() => void confirmDialog()}>Save name</button></div>
      </Modal>}
      {dialog?.kind === "delete" && <Modal title="Delete this form?" onClose={() => setDialog(null)}>
        <p className={styles.dialogCopy}>“{dialog.form.title}” and its responses will be permanently deleted.</p>
        <div className={styles.dialogActions}><button className={styles.secondaryButton} onClick={() => setDialog(null)}>Cancel</button><button className={styles.dangerButton} onClick={() => void confirmDialog()}>Delete form</button></div>
      </Modal>}
      {dialog?.kind === "share" && <Modal title="Your form is ready to share" onClose={() => setDialog(null)}>
        <p className={styles.dialogCopy}>Anyone with this link can respond.</p>
        <label className={styles.shareLabel}>Public link<input className={styles.dialogInput} readOnly value={dialog.value ?? ""} onFocus={(event) => event.currentTarget.select()} /></label>
        <div className={styles.dialogActions}><button className={styles.secondaryButton} onClick={() => setDialog(null)}>Close</button><button className={styles.primaryButton} onClick={() => void confirmDialog()}>Copy link</button></div>
      </Modal>}
      {toast && <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}
    </main>
  );
}
