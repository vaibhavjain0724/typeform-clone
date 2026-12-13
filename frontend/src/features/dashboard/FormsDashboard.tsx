"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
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

type IconName = "forms" | "contacts" | "automation" | "insights" | "pages" | "research" | "integrations" | "brand" | "search" | "workspace" | "invite" | "calendar" | "list";

function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    forms: <><rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M8 4v16M11.5 9h5M11.5 13h5"/></>,
    contacts: <><circle cx="9" cy="8" r="3"/><path d="M3.5 19v-1.3A4.7 4.7 0 0 1 8.2 13h1.6a4.7 4.7 0 0 1 4.7 4.7V19zM16 5.4a3 3 0 0 1 0 5.8M17 13.2a4.6 4.6 0 0 1 3.5 4.5V19"/></>,
    automation: <><circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="12" cy="18" r="2.2"/><path d="M8.2 6h7.6M7.3 8l3.5 7.8M16.7 8l-3.5 7.8"/></>,
    insights: <><path d="M4 19.5h16M5 17V9M10 17V5M15 17v-4M20 17V7"/></>,
    pages: <><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M9 9v11"/></>,
    research: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5M8 10.5h5M10.5 8v5"/></>,
    integrations: <><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M17 14v6M14 17h6"/></>,
    brand: <><path d="M4 8.5h16l1 11H3zM8 8.5V6a4 4 0 0 1 8 0v2.5M8 13h8"/></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></>,
    workspace: <><path d="M3.5 8h7l2 2h8v9.5h-17z"/><path d="M3.5 8V6.5h7l2 1.5"/></>,
    invite: <><circle cx="9" cy="8" r="3"/><path d="M3.5 19v-1.2A4.8 4.8 0 0 1 8.3 13h1.4a4.8 4.8 0 0 1 4.8 4.8V19zM18 8v6M15 11h6"/></>,
    calendar: <><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M7.5 3.5v3M16.5 3.5v3M3.5 9h17M7.5 12.5h3M7.5 16h3"/></>,
    list: <><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></>,
  };
  return <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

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
          <Link href="/forms" aria-current="page"><Icon name="forms" />Forms</Link><Link href="/team"><Icon name="contacts" /><MockFeature>Contacts</MockFeature></Link>
          <Link href="/integrations"><Icon name="automation" /><MockFeature>Automations</MockFeature></Link><Link href="/insights"><Icon name="insights" /><MockFeature>Insights</MockFeature></Link>
          <Link href="/pages"><Icon name="pages" /><MockFeature>Pages</MockFeature></Link><Link href="/integrations"><Icon name="research" /><MockFeature>Research Flow</MockFeature></Link>
        </nav>
        <div className={styles.topbarActions}><Link href="/integrations"><Icon name="integrations" /><MockFeature>Integrations</MockFeature></Link><Link href="/team"><Icon name="brand" /><MockFeature>Brand kit</MockFeature></Link><button type="button" className={styles.plansButton} disabled title="Plans are a placeholder"><MockFeature>View plans</MockFeature></button></div>
        <ThemeToggle />
        <div className={styles.avatar} aria-label="Default creator">V</div>
      </header>
      <div className={styles.workspaceLayout}>
        <aside className={styles.sidebar} aria-label="Workspace navigation">
          <button className={styles.sidebarCreate} onClick={createForm} disabled={create.isPending}>＋&nbsp; Create form</button>
          <label className={styles.searchBox}><Icon name="search" /><span className={styles.visuallyHidden}>Search forms</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search" /></label>
          <div className={styles.workspaceSideHeading}><span><Icon name="workspace" /><MockFeature>Workspaces</MockFeature></span><button type="button" aria-label="Add workspace (mock)" title="Adding workspaces is a placeholder" disabled><MockFeature>＋</MockFeature></button></div>
          <p className={styles.sidebarLabel}>Private <span aria-hidden="true">⌃</span></p>
          <nav className={styles.workspaceNav} aria-label="Workspace features">
            <Link href="/forms" aria-current="page"><Icon name="workspace" />My workspace <small>{forms.length}</small></Link>
          </nav>
          <div className={styles.sidebarQuota}><span>Responses collected</span><strong>{totalResponses} <small>total</small></strong><button type="button" disabled title="Response limits and plan upgrades are placeholders"><MockFeature>Response limit</MockFeature></button></div>
        </aside>
      <div className={styles.content}>
        <div className={styles.headingRow}>
          <div>
            <h1>My workspace <button type="button" aria-label="Workspace options (mock)" title="Workspace settings are a placeholder" disabled><MockFeature>···</MockFeature></button></h1>
            <p className={styles.subtitle}><Icon name="invite" /><MockFeature>Invite</MockFeature></p>
          </div>
          <div className={styles.workspaceControls}><button className={styles.mobileCreate} onClick={createForm} disabled={create.isPending}>＋ Create form</button><label><Icon name="calendar" /><select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="created">Date created</option><option value="updated">Date updated</option><option value="responses">Responses</option></select></label><button type="button" aria-pressed="true"><Icon name="list" />List</button><button type="button" aria-label="Grid view (mock)" title="Grid view is a mock feature" disabled><Icon name="pages" /><MockFeature>Grid</MockFeature></button></div>
        </div>

        <section className={styles.formColumns} aria-hidden="true"><span></span><span><MockFeature>Contacts</MockFeature></span><span>Responses</span><span><MockFeature>Completed</MockFeature></span><span>Updated</span><span><MockFeature>Integrations</MockFeature></span><span></span></section>
        <section className={styles.toolbar} aria-label="Search and sort forms">
          <label className={styles.searchBox}>
            <Icon name="search" />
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
                <span className={styles.formTile} aria-hidden="true"><svg viewBox="0 0 42 38" role="presentation"><path d="M3 9.5A5.5 5.5 0 0 1 8.5 4H18l4 4h11.5A5.5 5.5 0 0 1 39 13.5v16a5.5 5.5 0 0 1-5.5 5.5h-25A5.5 5.5 0 0 1 3 29.5z" fill="#d7756c"/><path d="M3 15h36v14.5a5.5 5.5 0 0 1-5.5 5.5h-25A5.5 5.5 0 0 1 3 29.5z" fill="#c95c54"/></svg></span>
                <div className={styles.cardHeader}>
                  <button className={styles.moreButton} aria-label={`Actions for ${form.title}`} aria-haspopup="menu" aria-expanded={actionMenuId === form.id} onClick={(event) => { event.stopPropagation(); setActionMenuId((id) => id === form.id ? null : form.id); }}>•••</button>
                </div>
                <div className={styles.formTitleCell}><Link className={styles.formTitle} href={`/forms/${form.id}/edit`}>{form.title}</Link><span className={`${styles.status} ${form.status === "published" ? styles.published : ""}`}><span className={styles.statusDot} />{form.status}</span></div>
                <span className={styles.contactState}>—</span>
                <span className={styles.rowStat}>{form.response_count || "—"}</span>
                <span className={styles.rowStat}>—</span>
                <span className={styles.rowDate}>{readableDate(form.updated_at)}</span>
                <span className={styles.integrationIcon}><Icon name="integrations" /></span>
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
