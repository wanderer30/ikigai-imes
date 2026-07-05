"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SubmissionStatus } from "@prisma/client";
import { toast } from "sonner";
import { updateSubmissionAction } from "@/lib/actions/submission.actions";
import { submissionStatusLabels } from "@/lib/constants";
import { submissionValuesToFormValues } from "@/lib/services/dynamic-form.schema";
import { DynamicFormRenderer } from "@/components/forms/dynamic-form-renderer";
import { AppHeader } from "@/components/layout/app-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type EditSubmissionClientProps = {
  submissionId: string;
  formId: string;
  formName: string;
  initialStatus: SubmissionStatus;
  fields: {
    id: string;
    label: string;
    fieldType: import("@prisma/client").FieldType;
    isRequired: boolean;
    options: { value: string; label: string }[];
    validationRules: {
      minValue: number | null;
      maxValue: number | null;
      regexPattern: string | null;
      errorMessage: string | null;
    }[];
  }[];
  values: { fieldId: string; value: string }[];
};

export function EditSubmissionClient({
  submissionId,
  formId,
  formName,
  initialStatus,
  fields,
  values,
}: EditSubmissionClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);

  async function handleSubmit(
    formValues: { fieldId: string; value: string | number | boolean | null }[],
  ) {
    const result = await updateSubmissionAction(submissionId, formId, {
      status,
      values: formValues,
    });

    if (!result.success) {
      toast.error(result.error ?? "Update failed");
      return;
    }

    toast.success("Record updated");
    router.push(`/forms/${formId}/records`);
  }

  return (
    <>
      <AppHeader title={`Edit — ${formName}`} description="Update submission values and status" />
      <div className="flex-1 overflow-auto p-6">
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Submission Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label>Status</Label>
              <Select
                value={status}
                onValueChange={(val) => setStatus(val as SubmissionStatus)}
              >
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(submissionStatusLabels).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DynamicFormRenderer
              fields={fields}
              defaultValues={submissionValuesToFormValues(fields, values)}
              onSubmit={handleSubmit}
              submitLabel="Save Changes"
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
