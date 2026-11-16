import type { SubmissionDetail as SubmissionDetailType } from "@/lib/services/submission.service";
import { formatSubmissionDate, shortRecordId } from "@/lib/utils/dates";
import { SubmissionStatusBadge } from "@/components/records/SubmissionStatusBadge";
import { Separator } from "@/components/ui/separator";

type SubmissionDetailProps = {
  detail: SubmissionDetailType;
};

export function SubmissionDetail({ detail }: SubmissionDetailProps) {
  return (
    <div className="submission-detail-print space-y-6">
      <div className="space-y-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
          {detail.formName}
        </h1>
        <p className="text-sm text-muted-foreground">
          Submission <span title={detail.id}>#{shortRecordId(detail.id)}</span>
          {detail.lineLabel ? ` · Line: ${detail.lineLabel}` : ""} · Submitted by:{" "}
          {detail.creator.fullName} ·{" "}
          {formatSubmissionDate(detail.createdAt)}
        </p>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Status:</span>
          <SubmissionStatusBadge status={detail.status} />
        </div>
      </div>

      <Separator />

      {detail.sections.map((section) => (
        <div key={section.title} className="space-y-3">
          <h2 className="border-b border-border pb-2 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            {section.title}
          </h2>
          <dl className="grid gap-2 sm:grid-cols-2">
            {section.fields.map((field) => (
              <div
                key={`${section.title}-${field.label}`}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3 border-b border-border/50 py-2 text-sm last:border-0"
              >
                <dt className="text-muted-foreground">{field.label}</dt>
                <dd className="font-medium text-foreground">{field.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}

      <p className="border-t border-border pt-4 text-xs text-muted-foreground">
        Last updated: {formatSubmissionDate(detail.updatedAt)} by {detail.updater.fullName}
      </p>
    </div>
  );
}
