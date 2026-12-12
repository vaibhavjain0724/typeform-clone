import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BuilderExperience } from "@/features/builder/BuilderExperience";

export default function EditFormPage(props: PageProps<"/forms/[id]/edit">) {
  return <Suspense fallback={<main role="status">Loading form…</main>}><EditFormContent params={props.params} /></Suspense>;
}

async function EditFormContent({ params }: Pick<PageProps<"/forms/[id]/edit">, "params">) {
  const { id } = await params;
  const formId = Number(id);
  if (!Number.isInteger(formId) || formId < 1) notFound();
  return <BuilderExperience formId={formId} />;
}
