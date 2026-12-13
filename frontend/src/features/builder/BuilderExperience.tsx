"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/client";
import { formApi, formKeys, useForm } from "@/lib/api/forms";
import type { Question, QuestionKind } from "@/lib/api/types";
import { toPlayerForm } from "@/lib/form-adapter";
import { questionKinds, questionTypeRegistry, validateQuestionConfig } from "@/question-types/registry";
import { Modal } from "@/components/ui/Modal";
import { Toast, type ToastTone } from "@/components/ui/Toast";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { MockFeature, MockLegend } from "@/features/shared/MockFeature";
import { FormPlayer } from "@/features/runner/FormPlayer";
import { useBuilderStore } from "./store";
import { QuestionList } from "./QuestionList";
import { QuestionEditor } from "./QuestionEditor";
import { SettingsPanel } from "./SettingsPanel";
import { BuilderSettings } from "./BuilderSettings";
import styles from "./Builder.module.css";

type ToastData = { message: string; tone: ToastTone; action?: { label: string; onClick: () => void } };

async function withSaveRetry<T>(operation: () => Promise<T>): Promise<T> {
  const delays = [1000, 2000, 4000];
  for (let attempt = 0; ; attempt += 1) {
    try { return await operation(); }
    catch (error) {
      const transient = error instanceof ApiError && (error.status === 0 || error.status >= 500);
      if (!transient || attempt >= delays.length) throw error;
      await new Promise((resolve) => window.setTimeout(resolve, delays[attempt]));
    }
  }
}

export function BuilderExperience({ formId, initialView = "content" }: { formId: number; initialView?: "content" | "share" }) {
  const queryClient = useQueryClient();
  const query = useForm(formId);
  const form = useBuilderStore((state) => state.form);
  const selectedId = useBuilderStore((state) => state.selectedQuestionId);
  const saveStatus = useBuilderStore((state) => state.saveStatus);
  const hydratedId = useRef<number | null>(null);
  const formTimer = useRef<number | undefined>(undefined);
  const questionTimers = useRef(new Map<number, number>());
  const activeSaves = useRef(new Set<Promise<unknown>>());
  const dirtyForm = useRef(false);
  const dirtyQuestions = useRef(new Set<number>());
  const [toast, setToast] = useState<ToastData | null>(null);
  const [dialog, setDialog] = useState<"preview" | "share" | null>(null);
  const [previewSize, setPreviewSize] = useState<"desktop" | "mobile">("desktop");
  const [settingsTab, setSettingsTab] = useState<"question" | "design" | "ending">("question");
  const [shareUrl, setShareUrl] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [builderView, setBuilderView] = useState<"content" | "share">(initialView);
  const [mobilePanel, setMobilePanel] = useState<"questions" | "settings" | null>(null);
  const [designOpen, setDesignOpen] = useState(false);
  const [themeTab, setThemeTab] = useState<"gallery" | "my-themes">("gallery");
  const [shareMode, setShareMode] = useState<"link" | "email" | "web" | "targeted">("link");
  const previewClose = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (dialog !== "preview") return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    previewClose.current?.focus();
    return () => previous?.focus();
  }, [dialog]);

  useEffect(() => {
    if (!mobilePanel) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobilePanel(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobilePanel]);

  useEffect(() => {
    if (query.data && hydratedId.current !== query.data.id) {
      useBuilderStore.getState().hydrate(query.data);
      hydratedId.current = query.data.id;
    }
  }, [query.data]);

  useEffect(() => () => {
    if (formTimer.current) window.clearTimeout(formTimer.current);
    for (const timer of questionTimers.current.values()) window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (saveStatus !== "saving") return;
    const warnBeforeExit = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warnBeforeExit);
    return () => window.removeEventListener("beforeunload", warnBeforeExit);
  }, [saveStatus]);

  const selectedQuestion = form?.questions.find((question) => question.id === selectedId) ?? null;

  function trackSave<T>(request: Promise<T>): Promise<T> {
    activeSaves.current.add(request);
    void request.then(() => activeSaves.current.delete(request), () => activeSaves.current.delete(request));
    return request;
  }

  function saveFormLater() {
    dirtyForm.current = true;
    if (formTimer.current) window.clearTimeout(formTimer.current);
    useBuilderStore.getState().setSaveStatus("saving");
    formTimer.current = window.setTimeout(async () => {
      formTimer.current = undefined;
      const latest = useBuilderStore.getState().form;
      if (!latest) return;
      if (!latest.title.trim()) {
        useBuilderStore.getState().setSaveStatus("error");
        setToast({ message: "A form title is required", tone: "error" });
        return;
      }
      try {
        const updated = await trackSave(withSaveRetry(() => formApi.update(formId, { title: latest.title, settings: latest.settings })));
        queryClient.setQueryData(formKeys.detail(formId), updated);
        if (useBuilderStore.getState().form?.title === latest.title && JSON.stringify(useBuilderStore.getState().form?.settings) === JSON.stringify(latest.settings)) dirtyForm.current = false;
        useBuilderStore.getState().setSaveStatus(activeSaves.current.size > 0 || dirtyQuestions.current.size > 0 ? "saving" : "saved");
      } catch (error) {
        useBuilderStore.getState().setSaveStatus("error");
        setToast({ message: error instanceof Error ? error.message : "Changes could not be saved", tone: "error", action: { label: "Retry", onClick: () => saveFormLater() } });
      }
    }, 800);
  }

  function saveQuestionLater(questionId: number) {
    dirtyQuestions.current.add(questionId);
    const oldTimer = questionTimers.current.get(questionId);
    if (oldTimer) window.clearTimeout(oldTimer);
    useBuilderStore.getState().setSaveStatus("saving");
    const timer = window.setTimeout(async () => {
      questionTimers.current.delete(questionId);
      const question = useBuilderStore.getState().form?.questions.find((item) => item.id === questionId);
      if (!question) return;
      const validated = validateQuestionConfig(question.type, question.config);
      if (!validated.success) {
        useBuilderStore.getState().setSaveStatus("error");
        setToast({ message: validated.error.issues[0]?.message ?? "Check this question’s settings", tone: "error" });
        return;
      }
      try {
        await trackSave(withSaveRetry(() => formApi.updateQuestion(formId, questionId, {
          title: question.title, description: question.description, required: question.required, config: validated.data,
        })));
        const current = useBuilderStore.getState().form?.questions.find((item) => item.id === questionId);
        if (current && current.title === question.title && current.description === question.description && current.required === question.required && JSON.stringify(current.config) === JSON.stringify(question.config)) dirtyQuestions.current.delete(questionId);
        useBuilderStore.getState().setSaveStatus(activeSaves.current.size > 0 || dirtyForm.current || dirtyQuestions.current.size > 0 ? "saving" : "saved");
      } catch (error) {
        useBuilderStore.getState().setSaveStatus("error");
        setToast({ message: error instanceof Error ? error.message : "Question changes could not be saved", tone: "error", action: { label: "Retry", onClick: () => saveQuestionLater(questionId) } });
      }
    }, 800);
    questionTimers.current.set(questionId, timer);
  }

  function patchQuestion(questionId: number, patch: Partial<Question>) {
    useBuilderStore.getState().updateQuestion(questionId, patch);
    saveQuestionLater(questionId);
  }

  async function flushPendingChanges() {
    if (formTimer.current) { window.clearTimeout(formTimer.current); formTimer.current = undefined; }
    for (const timer of questionTimers.current.values()) window.clearTimeout(timer);
    questionTimers.current.clear();
    await Promise.allSettled([...activeSaves.current]);
    const latest = useBuilderStore.getState().form;
    if (!latest) return;
    if (dirtyForm.current) {
      if (!latest.title.trim()) throw new Error("A form title is required");
      const updated = await trackSave(withSaveRetry(() => formApi.update(formId, { title: latest.title, settings: latest.settings })));
      queryClient.setQueryData(formKeys.detail(formId), updated);
      dirtyForm.current = false;
    }
    const currentForm = useBuilderStore.getState().form ?? latest;
    const changedQuestions = currentForm.questions.filter((question) => dirtyQuestions.current.has(question.id));
    const updates = changedQuestions.map((question) => {
      const validated = validateQuestionConfig(question.type, question.config);
      if (!validated.success) throw new Error(validated.error.issues[0]?.message ?? "Check the question settings");
      return trackSave(withSaveRetry(() => formApi.updateQuestion(formId, question.id, {
        title: question.title, description: question.description, required: question.required, config: validated.data,
      })));
    });
    await Promise.all(updates);
    for (const question of changedQuestions) dirtyQuestions.current.delete(question.id);
    useBuilderStore.getState().setSaveStatus("saved");
  }

  async function addQuestion(kind: QuestionKind) {
    try {
      const question = await formApi.addQuestion(formId, kind);
      useBuilderStore.getState().addQuestion(question);
      await queryClient.invalidateQueries({ queryKey: formKeys.detail(formId) });
    } catch (error) {
      setToast({ message: error instanceof Error ? error.message : "Could not add question", tone: "error" });
    }
  }

  async function reorderQuestions(ids: number[]) {
    useBuilderStore.getState().reorderQuestions(ids);
    try {
      await formApi.reorderQuestions(formId, ids);
      useBuilderStore.getState().setSaveStatus("saved");
    } catch (error) {
      useBuilderStore.getState().setSaveStatus("error");
      setToast({ message: error instanceof Error ? error.message : "Question order was not saved", tone: "error" });
      const refreshed = await formApi.get(formId).catch(() => null);
      if (refreshed) useBuilderStore.getState().hydrate(refreshed);
    }
  }

  async function removeQuestion(question: Question) {
    try {
      await formApi.removeQuestion(formId, question.id);
      useBuilderStore.getState().removeQuestion(question.id);
      setToast({ message: "Question deleted", tone: "success", action: { label: "Undo", onClick: () => void restoreQuestion(question.id) } });
    } catch (error) {
      setToast({ message: error instanceof Error ? error.message : "Could not delete question", tone: "error" });
    }
  }

  async function restoreQuestion(id: number) {
    try {
      const restored = await formApi.restoreQuestion(formId, id);
      useBuilderStore.getState().restoreQuestion(restored);
      setToast({ message: "Question restored", tone: "success" });
    } catch (error) {
      setToast({ message: error instanceof Error ? error.message : "Could not restore question", tone: "error" });
    }
  }

  async function duplicateQuestion(question: Question) {
    try {
      const duplicate = await formApi.duplicateQuestion(formId, question.id);
      useBuilderStore.getState().duplicateQuestion(duplicate);
      setToast({ message: "Question duplicated", tone: "success" });
    } catch (error) {
      setToast({ message: error instanceof Error ? error.message : "Could not duplicate question", tone: "error" });
    }
  }

  async function publish() {
    setPublishing(true);
    try {
      await flushPendingChanges();
      const result = await formApi.publish(formId);
      useBuilderStore.getState().updateForm({ status: "published", slug: result.slug, has_unpublished_changes: false });
      setShareUrl(result.public_url);
      setDialog("share");
      await queryClient.invalidateQueries({ queryKey: formKeys.all });
      await queryClient.invalidateQueries({ queryKey: formKeys.detail(formId) });
    } catch (error) {
      useBuilderStore.getState().setSaveStatus("error");
      const message = error instanceof ApiError ? error.message : "Could not publish this form";
      setToast({ message, tone: "error" });
    } finally {
      setPublishing(false);
    }
  }

  async function copyShareLink() {
    const publicLink = shareUrl || (form?.slug ? `${window.location.origin}/f/${form.slug}` : "");
    if (!publicLink) { setToast({ message: "Publish this form to create a share link", tone: "info" }); return; }
    try { await navigator.clipboard.writeText(publicLink); setToast({ message: "Link copied", tone: "success" }); }
    catch { setToast({ message: "Select and copy the link", tone: "info" }); }
  }

  const playerDefinition = useMemo(() => form ? toPlayerForm(form) : null, [form]);

  function addWelcomeScreen() {
    if (!form) return;
    const current = form.settings.welcome && typeof form.settings.welcome === "object" && !Array.isArray(form.settings.welcome)
      ? form.settings.welcome as Record<string, unknown> : {};
    useBuilderStore.getState().updateForm({ settings: { ...form.settings, welcome: { ...current, enabled: true, title: current.title || "Welcome" } } });
    setSettingsTab("design");
    saveFormLater();
  }

  if (query.isError && !form) return <main className={styles.builderState} role="alert"><p>{query.error.message}</p><button onClick={() => void query.refetch()}>Try again</button></main>;
  if (query.isPending || !form) return <main className={styles.builderState} role="status">Loading form…</main>;

  return <main className={styles.builderShell}>
    <header className={styles.builderHeader} data-view={builderView}>
      <div className={styles.builderBreadcrumb}><Link href="/forms">Forms</Link><span aria-hidden="true">›</span>
        <input aria-label="Form title" className={styles.formTitle} value={form.title} maxLength={200} disabled={publishing}
          onChange={(event) => { useBuilderStore.getState().updateForm({ title: event.target.value }); saveFormLater(); }} />
        {builderView === "share" && <><span aria-hidden="true">›</span><span>Share</span></>}
      </div>
      <nav className={styles.builderTabs} aria-label="Form builder sections">
        <MockLegend />
        <button type="button" aria-current={builderView === "content" ? "page" : undefined} onClick={() => setBuilderView("content")}>Content</button>
        <Link href="/integrations"><MockFeature>Workflow</MockFeature></Link><Link href="/integrations"><MockFeature>Connect</MockFeature></Link>
        <button type="button" aria-current={builderView === "share" ? "page" : undefined} onClick={() => setBuilderView("share")}>Share</button>
        <Link href={`/forms/${formId}/results`}>Results</Link>
      </nav>
      <div className={styles.headerActions}>
        <ThemeToggle />
        {builderView === "share" ? null : <>
        {form.status === "published" && <button className={styles.headerLink} onClick={async () => {
          try {
            await formApi.unpublish(formId);
            await queryClient.invalidateQueries({ queryKey: formKeys.all });
            await query.refetch();
            useBuilderStore.getState().updateForm({ status: "draft" });
            setToast({ message: "Form unpublished", tone: "success" });
          } catch (error) {
            setToast({ message: error instanceof Error ? error.message : "Could not unpublish form", tone: "error" });
          }
        }}>Unpublish</button>}
        <button className={styles.previewButton} onClick={() => setDialog("preview")}>Preview</button>
        <button className={styles.publishButton} onClick={() => void publish()} disabled={publishing || form.questions.length === 0}>
          {publishing ? "Publishing…" : form.status === "published" ? "Update" : "Publish"}
        </button>
        </>}
      </div>
    </header>

    {builderView === "content" && <div className={styles.builderToolbar} aria-label="Builder tools">
      <button className={styles.mobilePanelTrigger} type="button" aria-expanded={mobilePanel === "questions"} onClick={() => setMobilePanel(mobilePanel === "questions" ? null : "questions")}>Questions <span>{form.questions.length}</span></button>
      <button className={styles.mobilePanelTrigger} type="button" aria-expanded={mobilePanel === "settings"} onClick={() => setMobilePanel(mobilePanel === "settings" ? null : "settings")}>Settings</button>
      <details className={styles.toolbarAddMenu}><summary>＋&nbsp; Add content</summary><div role="menu" aria-label="Add question type">{questionKinds.map((kind) => <button key={kind} type="button" role="menuitem" onClick={(event) => { void addQuestion(kind); event.currentTarget.closest("details")?.removeAttribute("open"); }}>{questionTypeRegistry[kind].label}</button>)}</div></details>
      <button type="button" onClick={() => setDesignOpen(true)}>◉&nbsp; Design</button>
      <button type="button" onClick={() => { setPreviewSize("mobile"); setDialog("preview"); }} aria-label="Preview on mobile">▯</button>
      <button type="button" onClick={() => setDialog("preview")}>▷&nbsp; Preview</button>
      <span className={styles.toolbarSpacer} />
      <span className={`${styles.saveIndicator} ${saveStatus === "error" ? styles.saveError : ""}`} role="status">
        <span /> {saveStatus === "saving" ? "Saving" : saveStatus === "error" ? "Save error" : "Saved automatically"}
      </span>
    </div>}
    {builderView === "content" ? <div className={styles.builderGrid} inert={publishing}>
      {mobilePanel && <button className={styles.mobileDrawerBackdrop} type="button" aria-label="Close panel" onClick={() => setMobilePanel(null)} />}
      <QuestionList mobileOpen={mobilePanel === "questions"} onClose={() => setMobilePanel(null)} questions={form.questions} selectedId={selectedId} onSelect={(id) => { useBuilderStore.getState().selectQuestion(id); setMobilePanel(null); }}
        onReorder={(ids) => void reorderQuestions(ids)} onAdd={(kind) => void addQuestion(kind)}
        welcomeEnabled={Boolean(form.settings.welcome && typeof form.settings.welcome === "object" && (form.settings.welcome as Record<string, unknown>).enabled === true)}
        onAddWelcome={() => { addWelcomeScreen(); setMobilePanel(null); }} onEditEnding={() => { setSettingsTab("ending"); setMobilePanel("settings"); }} />
      {selectedQuestion ? <QuestionEditor question={selectedQuestion} onPatch={(patch) => patchQuestion(selectedQuestion.id, patch)}
        onDelete={() => void removeQuestion(selectedQuestion)} /> :
        <section className={styles.emptyCanvas}><div aria-hidden="true">✳</div><h1>Start with a question</h1><p>Add your first question to begin building the form.</p><button className={styles.canvasAddButton} onClick={() => void addQuestion("short_text")}>Add question</button></section>}
      <aside className={`${styles.inspector} ${mobilePanel === "settings" ? styles.mobileInspectorOpen : ""}`} role={mobilePanel === "settings" ? "dialog" : undefined} aria-modal={mobilePanel === "settings" ? true : undefined} aria-label={mobilePanel === "settings" ? "Builder settings" : undefined}>
        <div className={styles.mobileDrawerHeader}><strong>Settings</strong><button type="button" aria-label="Close settings" onClick={() => setMobilePanel(null)}>×</button></div>
        <div className={styles.inspectorTabs} role="tablist" aria-label="Builder panels">
          <button role="tab" aria-selected={settingsTab === "question"} onClick={() => setSettingsTab("question")}>Question</button>
          <button role="tab" aria-selected={settingsTab === "design"} onClick={() => setSettingsTab("design")}>Design</button>
          <button role="tab" aria-selected={settingsTab === "ending"} onClick={() => setSettingsTab("ending")}>Ending</button>
        </div>
        {settingsTab === "question" ? <SettingsPanel question={selectedQuestion}
          onPatch={(patch) => selectedQuestion && patchQuestion(selectedQuestion.id, patch)} /> :
          <BuilderSettings section={settingsTab} settings={form.settings} onChange={(settings) => {
            useBuilderStore.getState().updateForm({ settings });
            saveFormLater();
          }} />}
        {selectedQuestion && <div className={styles.questionActions}>
          <button type="button" onClick={() => void duplicateQuestion(selectedQuestion)}>Duplicate question</button>
        </div>}
        <div className={styles.mockInspectorTools}><button type="button" disabled title="Branching logic is a mock feature"><MockFeature>Logic</MockFeature><span>＋</span></button><button type="button" disabled title="Comments are a mock feature"><MockFeature>Comments</MockFeature></button></div>
      </aside>
    </div> : <section className={styles.shareWorkspace} aria-label="Share form">
      <nav className={styles.shareNav} aria-label="Sharing methods">
        <button className={shareMode === "link" ? styles.shareNavActive : ""} type="button" onClick={() => setShareMode("link")}>↗&nbsp; Share the link</button>
        <button className={shareMode === "email" ? styles.shareNavActive : ""} type="button" onClick={() => setShareMode("email")}>✉&nbsp; <MockFeature>Embed in an email</MockFeature></button>
        <button className={shareMode === "web" ? styles.shareNavActive : ""} type="button" onClick={() => setShareMode("web")}>▤&nbsp; <MockFeature>Embed in a web page</MockFeature></button>
        <button className={shareMode === "targeted" ? styles.shareNavActive : ""} type="button" onClick={() => setShareMode("targeted")}>♙&nbsp; <MockFeature>Get targeted respondents</MockFeature></button>
      </nav>
      <div className={styles.shareMain}>
        {shareMode === "link" ? <>
          <h1 className={styles.shareTitle}><span className={styles.shareDesktopTitle}>Choose how you’d like to share your form</span><span className={styles.shareMobileTitle}>Share</span></h1>
          <section className={styles.shareCard} aria-label="Share link and preview">
          <div className={styles.shareLinkRow}><button type="button" onClick={() => void copyShareLink()} disabled={form.status !== "published" || !form.slug}>↗&nbsp; Copy link</button><input aria-label="Public form link" readOnly value={shareUrl || (form.slug ? `${window.location.origin}/f/${form.slug}` : "Publish your form to create a link")} onFocus={(event) => event.currentTarget.select()} /><button type="button" disabled title="Custom links aren’t available in this version"><MockFeature>✎ Edit</MockFeature></button><button type="button" disabled aria-label="QR code mock" title="QR code download is a mock feature"><MockFeature>▦</MockFeature></button></div>
          <div className={styles.sharePreviewHeader}><span>Link preview</span><button type="button" disabled title="Preview customization is a mock feature"><MockFeature>Customize</MockFeature> ⌄</button></div>
          <div className={styles.sharePreviewStage}><article className={styles.linkPreview}><div className={styles.previewBrand}>▰&nbsp; typeformCLONE</div><div><strong>{form.title || "Untitled form"}</strong><p>{form.questions[0]?.title || "Share this form to collect responses."}</p><small>{form.slug ? `${window.location.host}/f/${form.slug}` : "Publish this form to activate sharing"}</small></div></article></div>
          {form.status !== "published" && <p className={styles.shareHint}>Publish this form before sharing its public link.</p>}
          </section>
          <h2 className={styles.embedHeading}>Embed form</h2>
          <div className={styles.embedChoices}>
            <button type="button" disabled title="Website embeds are a mock feature"><span className={`${styles.embedArt} ${styles.embedWeb}`} aria-hidden="true"><i /><b /><em /></span><MockFeature>On your website</MockFeature></button>
            <button type="button" disabled title="Email embeds are a mock feature"><span className={`${styles.embedArt} ${styles.embedEmail}`} aria-hidden="true"><i /><b /><em /></span><MockFeature>In your email</MockFeature></button>
          </div>
        </> : <div className={styles.sharePlaceholder}><h1><MockFeature>{shareMode === "email" ? "Embed in an email" : shareMode === "web" ? "Embed in a web page" : "Get targeted respondents"}</MockFeature></h1><p>This sharing option isn’t available in this version yet. You can still copy and share your public form link.</p><button type="button" onClick={() => setShareMode("link")}>Back to share link</button></div>}
        <button className={styles.exploreShare} type="button" disabled><MockFeature>Explore other ways to share</MockFeature></button>
        <section className={styles.mobileMoreWays}><h2>More ways to share</h2><p>Link customization and embeds are mock features.</p><button type="button" disabled><MockFeature>Customize your form link</MockFeature></button><button type="button" disabled><MockFeature>Embed on your website</MockFeature></button><button type="button" disabled><MockFeature>Embed in your email</MockFeature></button></section>
      </div>
      <aside className={styles.shareInspector} aria-label="Link preview settings"><h2><MockFeature>Share in</MockFeature></h2><div className={styles.socialLinks}><button type="button" disabled aria-label="Facebook (mock)" title="Mock feature">f</button><button type="button" disabled aria-label="LinkedIn (mock)" title="Mock feature">in</button><button type="button" disabled aria-label="X (mock)" title="Mock feature">𝕏</button><button type="button" disabled aria-label="Buffer (mock)" title="Mock feature">▱</button><button type="button" disabled aria-label="Linktree (mock)" title="Mock feature">✳</button></div><h2><MockFeature>Link preview</MockFeature></h2><label>Thumbnail<input disabled value="No thumbnail" readOnly /></label><label>Title<input value={form.title} readOnly /></label><label>Description<textarea value={form.questions[0]?.title || "Share this form to collect responses."} readOnly rows={5} /></label><span className={styles.inspectorHint}>Preview content is read-only in this version.</span></aside>
    </section>}

    {designOpen && <div className={styles.designBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDesignOpen(false); }} onKeyDown={(event) => { if (event.key === "Escape") setDesignOpen(false); }}><section className={styles.designDialog} role="dialog" aria-modal="true" aria-labelledby="design-heading"><header><span aria-hidden="true">⠿</span><h2 id="design-heading">Design</h2><button type="button" aria-label="Close design gallery" onClick={() => setDesignOpen(false)}>×</button></header><nav role="tablist" aria-label="Theme collection"><button type="button" role="tab" aria-selected={themeTab === "my-themes"} onClick={() => setThemeTab("my-themes")}><MockFeature>My themes</MockFeature></button><button type="button" role="tab" aria-selected={themeTab === "gallery"} onClick={() => setThemeTab("gallery")}>Gallery</button></nav>{themeTab === "gallery" ? <div className={styles.themeGrid}>{[
      { name: "Pearl white", accent: "#392f3b", bg: "#faf9f8", text: "#39323a", font: "system-ui, sans-serif" }, { name: "Classic blue", accent: "#1455b8", bg: "#ffffff", text: "#252b38", font: "system-ui, sans-serif" }, { name: "Inky black", accent: "#29232b", bg: "#29232b", text: "#ffffff", font: "system-ui, sans-serif" }, { name: "Forest green", accent: "#197d76", bg: "#ffffff", text: "#286e68", font: "Georgia, serif" }, { name: "Barceloneta", accent: "#2079a6", bg: "#edf6fb", text: "#294354", font: "system-ui, sans-serif" }, { name: "Eixample", accent: "#d89931", bg: "#fff6df", text: "#463b2b", font: "Georgia, serif" }, { name: "Montjuic", accent: "#65459a", bg: "#f3effb", text: "#3b3450", font: "system-ui, sans-serif" }, { name: "Paper invite", accent: "#39313b", bg: "#f5f1ec", text: "#39313b", font: "Georgia, serif" }, { name: "Art splash", accent: "#dc795d", bg: "#fce9e1", text: "#4b3832", font: "system-ui, sans-serif" }, { name: "Staged", accent: "#47404e", bg: "#f3f0f5", text: "#39323f", font: "system-ui, sans-serif" }, { name: "Filo fax", accent: "#286ca3", bg: "#eef5fa", text: "#293b4b", font: "ui-monospace, monospace" }, { name: "Orbital", accent: "#9477c4", bg: "#282332", text: "#ffffff", font: "system-ui, sans-serif" }, { name: "Taxi", accent: "#d0a81b", bg: "#fffcf0", text: "#39351f", font: "system-ui, sans-serif" }, { name: "Techie", accent: "#147684", bg: "#eaf7f8", text: "#263c40", font: "ui-monospace, monospace" }, { name: "Spaceboy", accent: "#5a4aad", bg: "#f2efff", text: "#332c56", font: "system-ui, sans-serif" }, { name: "Plain raspberry", accent: "#a73a64", bg: "#fff0f5", text: "#492d3a", font: "Georgia, serif" }, { name: "Warm paper", accent: "#ce8d37", bg: "#f5eddb", text: "#44382d", font: "Georgia, serif" }, { name: "Soft coral", accent: "#ef8e79", bg: "#fff4ef", text: "#453630", font: "system-ui, sans-serif" },
    ].map((theme) => <button className={styles.themeCard} key={theme.name} type="button" onClick={() => { const current = form.settings.theme && typeof form.settings.theme === "object" ? form.settings.theme as Record<string, unknown> : {}; const colors = current.colors && typeof current.colors === "object" ? current.colors as Record<string, unknown> : {}; const mode = theme.name === "Inky black" || theme.name === "Orbital" ? "dark" : "light"; useBuilderStore.getState().updateForm({ settings: { ...form.settings, theme: { ...current, mode, font: theme.font, accent: theme.accent, colors: { ...colors, question: theme.text, answer: theme.accent, button: theme.accent, background: theme.bg, buttonText: "#ffffff" } } } }); saveFormLater(); setToast({ message: `${theme.name} theme applied`, tone: "success" }); }}><span className={`${styles.themeSwatch} ${theme.name === "Inky black" ? styles.darkSwatch : ""}`} style={{ background: theme.bg, color: theme.text }}><span>Question<br /><i style={{ color: theme.accent }}>Answer</i></span><b style={{ background: theme.accent }} /></span><strong>{theme.name}</strong></button>)}</div> : <div className={styles.myThemes}><p>Your saved themes will appear here.</p><button type="button" onClick={() => { setDesignOpen(false); setSettingsTab("design"); }}>Edit current theme</button></div>}</section></div>}

    {dialog === "preview" && playerDefinition && <div className={styles.previewBackdrop} role="dialog" aria-modal="true" aria-label="Form preview" onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); setDialog(null); }
      else if (event.key === "Tab") {
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex='-1'])"));
        const first = controls[0]; const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }}>
      <div className={styles.previewDialog}>
        <header className={styles.previewHeader}>
          <div><strong>Preview</strong><span>See how your form feels to answer.</span></div>
          <div className={styles.previewTools}>
            <button aria-pressed={previewSize === "desktop"} onClick={() => setPreviewSize("desktop")}>Desktop</button>
            <button aria-pressed={previewSize === "mobile"} onClick={() => setPreviewSize("mobile")}>Mobile</button>
            <button ref={previewClose} className={styles.closePreview} aria-label="Close preview" onClick={() => setDialog(null)}>×</button>
          </div>
        </header>
        <div className={`${styles.previewFrame} ${previewSize === "mobile" ? styles.mobilePreview : ""}`}>
          <FormPlayer definition={playerDefinition} preview embedded />
        </div>
      </div>
    </div>}
    {dialog === "share" && <Modal title="Your form is ready to share" onClose={() => setDialog(null)}>
      <p className={styles.shareCopy}>Published as an immutable version. New responses will be validated against the version they opened.</p>
      <input className={styles.shareInput} readOnly value={shareUrl} onFocus={(event) => event.currentTarget.select()} aria-label="Public link" />
      <div className={styles.shareActions}><button className={styles.headerLink} onClick={() => setDialog(null)}>Close</button><button className={styles.publishButton} onClick={() => void copyShareLink()}>Copy link</button></div>
    </Modal>}
    {toast && <Toast message={toast.message} tone={toast.tone} action={toast.action} onClose={() => setToast(null)} />}
  </main>;
}
