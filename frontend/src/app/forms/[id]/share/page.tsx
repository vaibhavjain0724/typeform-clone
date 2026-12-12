import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BuilderExperience } from "@/features/builder/BuilderExperience";

export default function FormSharePage(props: PageProps<"/forms/[id]/share">) {
  return <Suspense fallback={<main role="status">Loading share settings…</main>}><FormShareContent params={props.params} /></Suspense>;
}

async function FormShareContent({ params }: Pick<PageProps<"/forms/[id]/share">, "params">) {
  const { id } = await params;
  const formId = Number(id);
  if (!Number.isInteger(formId) || formId < 1) notFound();
  return <BuilderExperience formId={formId} initialView="share" />;
}
