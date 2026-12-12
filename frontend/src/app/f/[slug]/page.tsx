import { Suspense } from "react";
import { PublicFormExperience } from "@/features/runner/PublicFormExperience";
import type { PublicFormData } from "@/lib/api/types";

export default function PublicFormPage(props: PageProps<"/f/[slug]">) {
  return <Suspense fallback={<main role="status">Loading your form…</main>}><PublicFormPageContent params={props.params} /></Suspense>;
}

async function PublicFormPageContent({ params }: Pick<PageProps<"/f/[slug]">, "params">) {
  const { slug } = await params;
  const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
  let initialForm: PublicFormData | undefined;
  try {
    const response = await fetch(`${apiBase}/api/public/forms/${encodeURIComponent(slug)}`, {
      next: { tags: [`form-${slug}`], revalidate: 3600 },
    });
    if (response.ok) initialForm = await response.json() as PublicFormData;
  } catch { /* The client query displays the service-unavailable state and can retry. */ }
  return <PublicFormExperience slug={slug} initialForm={initialForm} />;
}
