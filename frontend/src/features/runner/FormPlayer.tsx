"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import type { PlayerFormDefinition } from "@/lib/form-adapter";
import { validateAll, validateAnswer } from "./validate";
import { initialRunnerState, runnerReducer, type RunnerAction, type RunnerState } from "./state/reducer";
import { EndingScreen, QuestionScreen, WelcomeScreen } from "./screens/Screens";
import { NavArrows, ProgressBar } from "./chrome/Chrome";
import { useKeyboard } from "./hooks/useKeyboard";
import { useReducedMotion } from "./hooks/useReducedMotion";
import { useSwipe } from "./hooks/useSwipe";
import { applyTheme } from "./theme/applyTheme";
import styles from "./FormPlayer.module.css";

interface StoredState { idempotencyKey: string; answers: Record<string, unknown>; index: number }
interface VisualState { status: RunnerState["status"]; index: number; answers: Record<string, unknown>; dir: 1 | -1 }

export interface FormPlayerProps {
  definition: PlayerFormDefinition;
  slug?: string;
  version?: number;
  preview?: boolean;
  embedded?: boolean;
  showWelcome?: boolean;
  onStart?: (idempotencyKey: string) => Promise<void>;
  onProgress?: (answers: Record<string, unknown>, idempotencyKey: string) => Promise<void>;
  onSubmit?: (answers: Record<string, unknown>, idempotencyKey: string) => Promise<void>;
}

function makeKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isTextTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

function hasMeaningfulAnswer(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return false;
  if (Array.isArray(value)) return value.some(hasMeaningfulAnswer);
  if (typeof value === "object" && "other" in value) return hasMeaningfulAnswer(value.other);
  return true;
}

function getView(state: RunnerState): VisualState {
  return { status: state.status, index: state.index, answers: state.answers, dir: state.dir };
}

export function FormPlayer({ definition, slug, version = 1, preview = false, embedded = false, showWelcome = true, onStart, onProgress, onSubmit }: FormPlayerProps) {
  const welcome = showWelcome ? definition.welcome_screens[0] : undefined;
  const [state, dispatch] = useReducer(runnerReducer, initialRunnerState(Boolean(welcome)));
  const [outgoing, setOutgoing] = useState<VisualState | null>(null);
  const [submissionError, setSubmissionError] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [hydrated, setHydrated] = useState(preview || !slug);
  const stateRef = useRef(state);
  const isAnimating = useRef(false);
  const submitLock = useRef(false);
  const autoCommitTimer = useRef<number | undefined>(undefined);
  const transitionTimer = useRef<number | undefined>(undefined);
  const progressTimer = useRef<number | undefined>(undefined);
  const onSubmitRef = useRef(onSubmit);
  const onStartRef = useRef(onStart);
  const onProgressRef = useRef(onProgress);
  const startedKeyRef = useRef("");
  const startRequestRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const progressQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastProgressSignatureRef = useRef("");
  const [progressError, setProgressError] = useState("");
  useEffect(() => { onSubmitRef.current = onSubmit; }, [onSubmit]);
  useEffect(() => { onStartRef.current = onStart; }, [onStart]);
  useEffect(() => { onProgressRef.current = onProgress; }, [onProgress]);
  const ensureStarted = useCallback((key: string) => {
    if (preview || !slug || !onStartRef.current || startedKeyRef.current === key) return Promise.resolve();
    if (startRequestRef.current?.key === key) return startRequestRef.current.promise;
    const promise = Promise.resolve().then(() => onStartRef.current?.(key)).then(() => {
      startedKeyRef.current = key;
      setProgressError("");
    }).catch((error: unknown) => {
      if (startRequestRef.current?.key === key) startRequestRef.current = null;
      throw error;
    });
    startRequestRef.current = { key, promise };
    return promise;
  }, [preview, slug]);
  useEffect(() => { stateRef.current = state; }, [state]);
  const fields = definition.fields;
  const storageKey = !preview && slug ? `tf:${slug}:${version}` : null;
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    applyTheme(definition.theme);
    return () => {
      ["--q", "--a", "--btn", "--btn-text", "--button-fill", "--button-text", "--button-border", "--bg", "--bg-image", "--bg-overlay", "--bg-repeat", "--bg-size", "--radius", "--font", "--fields-align", "--choice-justify", "--fields-justify", "--screens-align",
        "--question-size", "--question-mobile-size", "--description-size", "--description-mobile-size", "--answer-size",
        "--answer-mobile-size", "--choice-size", "--choice-mobile-size", "--screen-title-size", "--screen-title-mobile-size"]
        .forEach((property) => document.documentElement.style.removeProperty(property));
    };
  }, [definition.theme]);

  useEffect(() => {
    if (!storageKey) return;
    let stored: string | null = null;
    try { stored = localStorage.getItem(storageKey); } catch { /* Storage can be disabled by the browser. */ }
    let nextKey = makeKey();
    if (stored) {
      try {
        const data = JSON.parse(stored) as StoredState;
        nextKey = data.idempotencyKey;
        dispatch({ type: "RESTORE", index: Math.min(data.index, Math.max(0, fields.length - 1)),
          answers: data.answers, status: "question" });
      } catch {
        try { localStorage.removeItem(storageKey); } catch { /* Continue without persistence. */ }
      }
    }
    const hydrationTimer = window.setTimeout(() => {
      setIdempotencyKey(nextKey);
      setHydrated(true);
    }, 0);
    return () => window.clearTimeout(hydrationTimer);
  }, [fields.length, storageKey]);

  useEffect(() => {
    if (!storageKey || !hydrated || state.status === "ending" || state.status === "submitting") return;
    if (idempotencyKey) {
      try { localStorage.setItem(storageKey, JSON.stringify({ idempotencyKey, answers: state.answers, index: state.index })); } catch { /* Continue without persistence. */ }
    }
  }, [hydrated, idempotencyKey, state, storageKey]);

  useEffect(() => {
    if (!hydrated || !idempotencyKey || state.status !== "question" || !Object.values(state.answers).some(hasMeaningfulAnswer)) return;
    void ensureStarted(idempotencyKey).catch((error: unknown) => {
      setProgressError(error instanceof Error ? error.message : "Your response start could not be saved.");
    });
  }, [ensureStarted, hydrated, idempotencyKey, state.answers, state.status]);

  useEffect(() => {
    const started = idempotencyKey && (startedKeyRef.current === idempotencyKey || startRequestRef.current?.key === idempotencyKey);
    const hasAnswer = Object.values(state.answers).some(hasMeaningfulAnswer);
    if (!hydrated || !idempotencyKey || state.status !== "question" || (!hasAnswer && !started) || preview || !slug || !onProgressRef.current) return;
    const signature = JSON.stringify(state.answers);
    if (signature === lastProgressSignatureRef.current) return;
    const answers = state.answers;
    const key = idempotencyKey;
    progressTimer.current = window.setTimeout(() => {
      lastProgressSignatureRef.current = signature;
      const pending = progressQueueRef.current.catch(() => undefined).then(async () => {
        await ensureStarted(key);
        await onProgressRef.current?.(answers, key);
        setProgressError("");
      });
      progressQueueRef.current = pending.catch((error: unknown) => {
        lastProgressSignatureRef.current = "";
        setProgressError(error instanceof Error ? error.message : "Your answer could not be saved.");
      });
    }, 650);
    return () => {
      if (progressTimer.current) window.clearTimeout(progressTimer.current);
      progressTimer.current = undefined;
    };
  }, [ensureStarted, hydrated, idempotencyKey, preview, slug, state.answers, state.index, state.status]);

  useEffect(() => {
    if (welcome || preview) return;
    const timer = window.setTimeout(() => document.querySelector<HTMLElement>("[data-active-screen='true'] input, [data-active-screen='true'] textarea, [data-active-screen='true'] [role='radio'], [data-active-screen='true'] button")?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [preview, welcome]);

  const finishTransition = useCallback(() => {
    setOutgoing(null);
    isAnimating.current = false;
    const current = stateRef.current;
    if (current.status === "ending") document.getElementById("ending-title")?.focus();
    else if (current.status === "question") {
      document.querySelector<HTMLElement>("[data-active-screen='true'] input, [data-active-screen='true'] textarea, [data-active-screen='true'] [role='radio'], [data-active-screen='true'] button")?.focus();
    }
  }, []);

  const transitionTo = useCallback((action: RunnerAction, direction: 1 | -1) => {
    if (isAnimating.current) return;
    if (transitionTimer.current) window.clearTimeout(transitionTimer.current);
    isAnimating.current = true;
    setOutgoing({ ...getView(stateRef.current), dir: direction });
    dispatch(action);
    transitionTimer.current = window.setTimeout(finishTransition, reducedMotion ? 170 : 530);
  }, [finishTransition, reducedMotion]);

  const goTo = useCallback((index: number) => {
    const current = stateRef.current;
    if (current.status !== "question" || index < 0 || index >= fields.length || index === current.index) return;
    transitionTo({ type: "GO", to: index }, index < current.index ? -1 : 1);
  }, [fields.length, transitionTo]);

  const onAnswer = useCallback((ref: string, value: unknown) => {
    dispatch({ type: "ANSWER", ref, value });
  }, []);

  const commitActive = useCallback((selectedAnswer?: { ref: string; value: unknown }) => {
    const current = stateRef.current;
    if (current.status !== "question" || isAnimating.current) return;
    const field = fields[current.index];
    if (!field) return;
    if (selectedAnswer && selectedAnswer.ref !== field.ref) return;
    const currentValue = selectedAnswer ? selectedAnswer.value : current.answers[field.ref];
    const validation = validateAnswer(field, currentValue);
    if (!validation.valid) {
      dispatch({ type: "COMMIT", ref: field.ref, error: validation.error });
      return;
    }
    const answers = { ...current.answers };
    if (validation.value === undefined) delete answers[field.ref]; else answers[field.ref] = validation.value;
    const last = current.index === fields.length - 1;
    if (last) {
      const result = validateAll(fields, answers);
      const errorKeys = Object.keys(result.errors);
      if (errorKeys.length) {
        const firstIndex = fields.findIndex((item) => item.ref === errorKeys[0]);
        transitionTo({ type: "SET_ERRORS", errors: result.errors, firstIndex }, -1);
        return;
      }
    }
    setSubmissionError("");
    transitionTo({ type: "COMMIT", ref: field.ref, value: validation.value, last }, 1);
  }, [fields, transitionTo]);

  useEffect(() => {
    if (state.status !== "submitting" || submitLock.current) return;
    submitLock.current = true;
    void (async () => {
      try {
        if (!preview && onSubmitRef.current) {
          await ensureStarted(idempotencyKey).catch((error: unknown) => {
            setProgressError(error instanceof Error ? error.message : "Response tracking is temporarily unavailable.");
          });
          await progressQueueRef.current;
          await onSubmitRef.current(validateAll(fields, state.answers).clean, idempotencyKey);
        }
        if (storageKey) { try { localStorage.removeItem(storageKey); } catch { /* Submission succeeded without storage access. */ } }
        window.setTimeout(() => transitionTo({ type: "SUBMIT_DONE" }, 1), 550);
      } catch (error) {
        submitLock.current = false;
        if (error instanceof ApiError && error.fields && Object.keys(error.fields).length) {
          const errors = error.fields;
          const ref = Object.keys(errors)[0]!;
          const firstIndex = fields.findIndex((field) => field.ref === ref);
          window.setTimeout(() => dispatch({ type: "SUBMIT_FAILED", errors, firstIndex: Math.max(firstIndex, 0) }), 550);
        } else {
          window.setTimeout(() => dispatch({ type: "SUBMIT_FAILED" }), 550);
          setSubmissionError(error instanceof Error ? error.message : "Something went wrong. Please try again");
        }
      }
    })();
  }, [ensureStarted, fields, idempotencyKey, preview, state.answers, state.status, storageKey, transitionTo]);

  useEffect(() => () => {
    if (autoCommitTimer.current) window.clearTimeout(autoCommitTimer.current);
    if (transitionTimer.current) window.clearTimeout(transitionTimer.current);
    if (progressTimer.current) window.clearTimeout(progressTimer.current);
  }, []);

  const retryProgress = useCallback(() => {
    if (!idempotencyKey || !onProgressRef.current) return;
    const answers = stateRef.current.answers;
    const pending = progressQueueRef.current.catch(() => undefined).then(async () => {
      await ensureStarted(idempotencyKey);
      await onProgressRef.current?.(answers, idempotencyKey);
      setProgressError("");
    });
    progressQueueRef.current = pending.catch((error: unknown) => {
      setProgressError(error instanceof Error ? error.message : "Your answer could not be saved.");
    });
  }, [ensureStarted, idempotencyKey]);

  const onAutoCommit = useCallback((ref: string, value: unknown) => {
    if (autoCommitTimer.current) window.clearTimeout(autoCommitTimer.current);
    autoCommitTimer.current = window.setTimeout(() => commitActive({ ref, value }), 350);
  }, [commitActive]);

  const keyHandler = useCallback((event: KeyboardEvent) => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || isAnimating.current) return;
    const current = stateRef.current;
    if (current.status === "welcome" && event.key === "Enter") {
      event.preventDefault();
      transitionTo({ type: "START" }, 1);
      return;
    }
    if (current.status !== "question") return;
    const field = fields[current.index];
    if (!field) return;
    if (event.key === "Enter") {
      if (event.shiftKey && field.type === "long_text") return;
      event.preventDefault();
      commitActive();
      return;
    }
    if (event.key === "Tab" || event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (event.key === "ArrowUp" || (event.key === "Tab" && event.shiftKey)) goTo(current.index - 1);
      else goTo(current.index + 1);
      return;
    }
    const active = document.activeElement;
    if (isTextTarget(active)) return;
    if (field.type === "multiple_choice" && definition.settings.showLetters) {
      const letter = event.key.toUpperCase().charCodeAt(0) - 65;
      const choice = field.properties?.choices?.[letter];
      if (letter >= 0 && choice) {
        event.preventDefault();
        if (field.properties?.allow_multiple_selection) {
          const selected = Array.isArray(current.answers[field.ref]) ? current.answers[field.ref] as string[] : [];
          onAnswer(field.ref, selected.includes(choice.ref) ? selected.filter((item) => item !== choice.ref) : [...selected, choice.ref]);
        } else {
          onAnswer(field.ref, choice.ref);
          onAutoCommit(field.ref, choice.ref);
        }
      } else if (letter >= 0 && letter === (field.properties?.choices?.length ?? 0) && field.properties?.allow_other_choice) {
        event.preventDefault();
        onAnswer(field.ref, { other: "" });
      }
    } else if (field.type === "yes_no" && ["y", "n"].includes(event.key.toLowerCase())) {
      event.preventDefault();
      onAnswer(field.ref, event.key.toLowerCase() === "y");
      onAutoCommit(field.ref, event.key.toLowerCase() === "y");
    } else if (field.type === "rating" && /^[0-9]$/.test(event.key)) {
      const value = event.key === "0" ? 10 : Number(event.key);
      if (value <= (field.properties?.steps ?? 5)) {
        event.preventDefault();
        onAnswer(field.ref, value);
        onAutoCommit(field.ref, value);
      }
    } else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && active instanceof HTMLElement) {
      const group = active.closest("[role='radiogroup'],[role='group']");
      if (group) {
        const options = Array.from(group.querySelectorAll<HTMLElement>("button[role='radio'],button[role='checkbox']"));
        const currentOption = options.indexOf(active);
        const step = event.key === "ArrowRight" ? 1 : -1;
        options[(currentOption + step + options.length) % options.length]?.focus();
      }
    }
  }, [commitActive, definition.settings.showLetters, fields, goTo, onAnswer, onAutoCommit, transitionTo]);
  useKeyboard(keyHandler);

  const progress = useMemo(() => state.status === "ending" ? 100
    : fields.length ? Object.values(state.answers).filter((value) => value !== "" && value !== undefined).length / fields.length * 100 : 0,
  [fields.length, state.answers, state.status]);

  const renderView = (view: VisualState) => {
    if (view.status === "welcome" && welcome) return <WelcomeScreen screen={welcome} onStart={() => transitionTo({ type: "START" }, 1)} />;
    if (view.status === "question") {
      const field = fields[view.index];
      if (!field) return null;
      return <QuestionScreen field={field} answer={view.answers[field.ref]} error={state.errors[field.ref]} index={view.index}
        count={fields.length} showLetters={definition.settings.showLetters} onAnswer={(value) => onAnswer(field.ref, value)}
        onCommit={() => commitActive()} onAutoCommit={onAutoCommit} />;
    }
    if (view.status === "ending") return <EndingScreen screen={definition.thankyou_screens[0] ?? { ref: "thank-you", title: "Thanks for your response!" }} />;
    if (view.status === "submitting") return <section className={styles.submitting} aria-live="polite">Submitting your response…</section>;
    return null;
  };

  const touch = useSwipe(() => goTo(stateRef.current.index + 1), () => goTo(stateRef.current.index - 1));

  return <main className={`${styles.stage} ${embedded ? styles.embedded : ""} ${reducedMotion ? styles.reducedMotion : ""}`} onTouchStart={touch.onTouchStart} onTouchEnd={touch.onTouchEnd}>
    <ProgressBar value={progress} visible={state.status !== "welcome" && definition.settings.showProgressBar} />
    <div className={styles.liveRegion} aria-live="polite" aria-atomic="true">
      {state.status === "question" ? `Question ${state.index + 1} of ${fields.length}` : ""}
    </div>
    {outgoing && <div className={`${styles.screenFrame} ${outgoing.dir === 1 ? styles.exitForward : styles.exitBack}`} aria-hidden="true" inert>
      {renderView(outgoing)}
    </div>}
    <div className={`${styles.screenFrame} ${outgoing ? styles.enter : ""} ${state.dir === 1 ? styles.enterForward : styles.enterBack}`} data-active-screen="true" inert={Boolean(outgoing)}>
      {renderView(getView(state))}
    </div>
    {progressError && state.status === "question" && <div className={styles.progressError} role="status"><span>Your progress could not be saved. {progressError}</span><button onClick={retryProgress}>Retry saving</button></div>}
    {submissionError && <div className={styles.submitError} role="alert"><span>{submissionError}</span><button onClick={() => commitActive()}>Try again</button></div>}
    {state.status === "question" && <NavArrows previous={() => goTo(state.index - 1)} next={() => goTo(state.index + 1)}
      previousDisabled={state.index === 0} nextDisabled={state.index === fields.length - 1} hidden={!definition.settings.showNavArrows} />}
    <footer className={styles.playerFooter}>{state.status === "ending" && <span>How you ask is everything</span>}<b>Powered by <strong>typeformCLONE</strong></b></footer>
  </main>;
}
