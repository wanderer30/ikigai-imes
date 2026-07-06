"use client";

import { FieldType } from "@prisma/client";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  buildDynamicFormSchema,
  getDefaultValues,
  formValuesToSubmissionValues,
  type DynamicFormValues,
} from "@/lib/services/dynamic-form.schema";
import {
  getFieldSpanClass,
  getSectionGridClass,
  type FormSectionWithFields,
} from "@/lib/services/form-sections";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type RendererField = {
  id: string;
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  columnSpan?: number;
  options: { value: string; label: string }[];
  validationRules: {
    minValue: number | null;
    maxValue: number | null;
    regexPattern: string | null;
    errorMessage: string | null;
  }[];
};

type DynamicFormRendererProps = {
  fields?: RendererField[];
  sections?: FormSectionWithFields[];
  defaultValues?: DynamicFormValues;
  onSubmit: (values: { fieldId: string; value: string | number | boolean | null }[]) => Promise<void>;
  submitLabel?: string;
  onCancel?: () => void;
};

function fieldInputToRenderer(field: FormSectionWithFields["fields"][number]): RendererField {
  return {
    id: field.id!,
    label: field.label,
    fieldType: field.fieldType,
    isRequired: field.isRequired,
    columnSpan: field.columnSpan,
    options: (field.options ?? []).map((o) => ({ value: o.value, label: o.label })),
    validationRules: field.validation
      ? [
          {
            minValue: field.validation.minValue ?? null,
            maxValue: field.validation.maxValue ?? null,
            regexPattern: field.validation.regexPattern ?? null,
            errorMessage: field.validation.errorMessage ?? null,
          },
        ]
      : [],
  };
}

function resolveSections(
  sections?: FormSectionWithFields[],
  fields?: RendererField[],
): { section: FormSectionWithFields; rendererFields: RendererField[] }[] {
  if (sections && sections.length > 0) {
    return sections.map((section) => ({
      section,
      rendererFields: section.fields.map(fieldInputToRenderer),
    }));
  }

  if (fields && fields.length > 0) {
    return [
      {
        section: {
          id: "general",
          title: "General",
          order: 0,
          columns: 1,
          fields: [],
        },
        rendererFields: fields,
      },
    ];
  }

  return [];
}

export function DynamicFormRenderer({
  fields,
  sections: sectionsProp,
  defaultValues,
  onSubmit,
  submitLabel = "Submit",
  onCancel,
}: DynamicFormRendererProps) {
  const resolved = resolveSections(sectionsProp, fields);
  const flatFields = resolved.flatMap((r) => r.rendererFields);
  const schema = buildDynamicFormSchema(flatFields);
  const form = useForm<DynamicFormValues>({
    resolver: zodResolver(schema) as Resolver<DynamicFormValues>,
    defaultValues: defaultValues ?? getDefaultValues(flatFields),
  });

  async function handleSubmit(values: DynamicFormValues) {
    await onSubmit(formValuesToSubmissionValues(values));
  }

  function renderFieldControl(field: RendererField) {
    switch (field.fieldType) {
      case FieldType.TEXTAREA:
        return (
          <FormField
            key={field.id}
            control={form.control}
            name={field.id}
            render={({ field: formField }) => (
              <FormItem>
                <FormLabel>
                  {field.label}
                  {field.isRequired ? " *" : ""}
                </FormLabel>
                <FormControl>
                  <Textarea {...formField} value={String(formField.value ?? "")} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        );
      case FieldType.NUMBER:
        return (
          <FormField
            key={field.id}
            control={form.control}
            name={field.id}
            render={({ field: formField }) => (
              <FormItem>
                <FormLabel>
                  {field.label}
                  {field.isRequired ? " *" : ""}
                </FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    {...formField}
                    value={
                      formField.value === undefined || formField.value === null
                        ? ""
                        : String(formField.value)
                    }
                    onChange={(e) =>
                      formField.onChange(
                        e.target.value === "" ? undefined : Number(e.target.value),
                      )
                    }
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        );
      case FieldType.DATE:
        return (
          <FormField
            key={field.id}
            control={form.control}
            name={field.id}
            render={({ field: formField }) => (
              <FormItem>
                <FormLabel>
                  {field.label}
                  {field.isRequired ? " *" : ""}
                </FormLabel>
                <FormControl>
                  <Input type="date" {...formField} value={String(formField.value ?? "")} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        );
      case FieldType.DROPDOWN:
        return (
          <FormField
            key={field.id}
            control={form.control}
            name={field.id}
            render={({ field: formField }) => (
              <FormItem>
                <FormLabel>
                  {field.label}
                  {field.isRequired ? " *" : ""}
                </FormLabel>
                <Select onValueChange={formField.onChange} value={String(formField.value ?? "")}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select an option" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {field.options.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        );
      case FieldType.CHECKBOX:
        return (
          <FormField
            key={field.id}
            control={form.control}
            name={field.id}
            render={({ field: formField }) => (
              <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4">
                <FormControl>
                  <Checkbox checked={!!formField.value} onCheckedChange={formField.onChange} />
                </FormControl>
                <div className="space-y-1 leading-none">
                  <FormLabel>
                    {field.label}
                    {field.isRequired ? " *" : ""}
                  </FormLabel>
                  <FormMessage />
                </div>
              </FormItem>
            )}
          />
        );
      default:
        return (
          <FormField
            key={field.id}
            control={form.control}
            name={field.id}
            render={({ field: formField }) => (
              <FormItem>
                <FormLabel>
                  {field.label}
                  {field.isRequired ? " *" : ""}
                </FormLabel>
                <FormControl>
                  <Input {...formField} value={String(formField.value ?? "")} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        );
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-8">
        {resolved.map(({ section, rendererFields }) => (
          <div key={section.id} className="mb-8">
            {section.title ? (
              <h3 className="mb-4 border-b border-slate-200 pb-2 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
                {section.title}
              </h3>
            ) : null}
            <div className={cn("grid gap-4", getSectionGridClass(section.columns))}>
              {rendererFields.map((field) => (
                <div
                  key={field.id}
                  className={getFieldSpanClass(field.columnSpan ?? 1, section.columns)}
                >
                  {renderFieldControl(field)}
                </div>
              ))}
            </div>
          </div>
        ))}
        <div className="flex gap-2">
          <Button type="submit">{submitLabel}</Button>
          {onCancel ? (
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          ) : null}
        </div>
      </form>
    </Form>
  );
}
