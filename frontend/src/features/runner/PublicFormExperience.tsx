"use client";

import { useMemo } from "react";
import { ApiError } from "@/lib/api/client";
import { formApi } from "@/lib/api/forms";
import { toPlayerForm } from "@/lib/form-adapter";
import { useQuery } from "@tanstack/react-query";
import { FormPlayer } from "./FormPlayer";
import styles from "./PublicFormExperience.module.css";
import type { PublicFormData } from "@/lib/api/types";

async function withRetry<T>(operation: () => Promise<T>): Promise<T> {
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

export function PublicFormExperience({ slug, initialForm }: { slug: string; initialForm?: PublicFormData }) {
  const query = useQuery({ queryKey: ["public-form", slug], queryFn: () => formApi.publicForm(slug), retry: 3,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000), staleTime: 60_000,
    ...(initialForm ? { initialData: initialForm } : {}) });
  const definition = useMemo(() => query.data ? toPlayerForm(query.data.snapshot) : null, [query.data]);

  if (query.isPending) return <main className={styles.loading} role="status"><div className={styles.spinner} /><p>Loading your form…</p></main>;
  if (query.isError || !definition) return <main className={styles.unavailable}>
    <div className={styles.mark} aria-hidden="true">✳</div>
    <h1>This form isn’t available</h1>
    <p>It may have been unpublished or the link may be incorrect.</p>
    <button onClick={() => void query.refetch()}>Try again</button>
  </main>;

  return <FormPlayer definition={definition} slug={slug} version={query.data.version}
    onStart={async (idempotencyKey) => {
      await withRetry(() => formApi.startResponse(slug, { idempotency_key: idempotencyKey, version: query.data.version }));
    }}
    onProgress={async (answers, idempotencyKey) => {
      await withRetry(() => formApi.saveResponseProgress(slug, {
        answers, idempotency_key: idempotencyKey, version: query.data.version,
      }));
    }}
    onSubmit={async (answers, idempotencyKey) => {
      await withRetry(() => formApi.submit(slug, {
        answers, idempotency_key: idempotencyKey, version: query.data.version,
      }));
    }} />;
}
