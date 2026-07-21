"use client";

import type { PublishedFormTemplate } from "@/lib/services/form.service";
import { TemplatePickerContent } from "@/components/forms/builder/TemplatePickerContent";
import { BackLink, PageContent } from "@/components/layout/app-header";

type AdvancedFormPageClientProps = {
  publishedForms: PublishedFormTemplate[];
};

export function AdvancedFormPageClient({ publishedForms }: AdvancedFormPageClientProps) {
  return (
    <PageContent>
      <div className="mx-auto max-w-4xl py-6">
        <div className="mb-6">
          <BackLink href="/forms/new">Change mode</BackLink>
          <h1 className="font-heading text-xl font-semibold text-foreground">
            Choose a starting point
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Select a template to pre-fill the builder, or start from scratch
          </p>
        </div>

        <TemplatePickerContent publishedForms={publishedForms} />
      </div>
    </PageContent>
  );
}
