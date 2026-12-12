"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/client";
import { formApi, formKeys, useForm } from "@/lib/api/forms";
import type { Question, QuestionKind } from "@/lib/api/types";
import { toPlayerForm } from "@/lib/form-adapter";
import { validateQuestionConfig } from "@/question-types/registry";
import { Modal } from "@/components/ui/Modal";
import { Toast, type ToastTone } from "@/components/ui/Toast";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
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

export function BuilderExperience({ formId }: { formId: number }) {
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
  const previewClose = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (dialog !== "preview") return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    previewClose.current?.focus();
    return () => previous?.focus();
  }, [dialog]);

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
    try { await navigator.clipboard.writeText(shareUrl); setToast({ message: "Link copied", tone: "success" }); }
    catch { setToast({ message: "Select and copy the link", tone: "info" }); }
  }

  const playerDefinition = useMemo(() => form ? toPlayerForm(form) : null, [form]);

  if (query.isError && !form) return <main className={styles.builderState} role="alert"><p>{query.error.message}</p><button onClick={() => void query.refetch()}>Try again</button></main>;
  if (query.isPending || !form) return <main className={styles.builderState} role="status">Loading form…</main>;

  return <main className={styles.builderShell}>
    <header className={styles.builderHeader}>
      <Link href="/forms" className={styles.backLink} aria-label="Back to forms">‹</Link>
      <input aria-label="Form title" className={styles.formTitle} value={form.title} maxLength={200} disabled={publishing}
        onChange={(event) => { useBuilderStore.getState().updateForm({ title: event.target.value }); saveFormLater(); }} />
      <span className={`${styles.saveIndicator} ${saveStatus === "error" ? styles.saveError : ""}`} role="status">
        <span /> {saveStatus === "saving" ? "Saving" : saveStatus === "error" ? "Save error" : "Saved"}
      </span>
      <div className={styles.headerActions}>
        <ThemeToggle />
        <Link href={`/forms/${formId}/results`} className={styles.headerLink}>Results</Link>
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
      </div>
    </header>

    <div className={styles.builderGrid} inert={publishing}>
      <QuestionList questions={form.questions} selectedId={selectedId} onSelect={(id) => useBuilderStore.getState().selectQuestion(id)}
        onReorder={(ids) => void reorderQuestions(ids)} onAdd={(kind) => void addQuestion(kind)} />
      {selectedQuestion ? <QuestionEditor question={selectedQuestion} onPatch={(patch) => patchQuestion(selectedQuestion.id, patch)} /> :
        <section className={styles.emptyCanvas}><div aria-hidden="true">✳</div><h1>Start with a question</h1><p>Add your first question to begin building the form.</p><button className={styles.canvasAddButton} onClick={() => void addQuestion("short_text")}>Add question</button></section>}
      <aside className={styles.inspector}>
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
          <button type="button" onClick={() => void duplicateQuestion(selectedQuestion)}>Duplicate</button>
          <button type="button" className={styles.removeAction} onClick={() => void removeQuestion(selectedQuestion)}>Delete question</button>
        </div>}
      </aside>
    </div>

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
