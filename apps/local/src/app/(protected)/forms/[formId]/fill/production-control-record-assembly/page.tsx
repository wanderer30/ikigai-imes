import { redirect } from "next/navigation";

type PageProps = {
  params: Promise<{ formId: string }>;
};

/** The shared PCR lives on the Assembly page's PCR tab. */
export default async function PCRAssemblyFillPage({ params }: PageProps) {
  const { formId } = await params;
  redirect(`/forms/assembly?form=${encodeURIComponent(formId)}`);
}
