import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ResultsExperience } from "@/features/results/ResultsExperience";

export default function FormResultsPage(props: PageProps<"/forms/[id]/results">) {
  return <Suspense fallback={<main role="status">Loading results…</main>}><FormResultsContent params={props.params} /></Suspense>;
}

async function FormResultsContent({ params }: Pick<PageProps<"/forms/[id]/results">, "params">) {
  const { id } = await params;
  const formId = Number(id);
  if (!Number.isInteger(formId) || formId < 1) notFound();
  return <ResultsExperience formId={formId} />;
}
