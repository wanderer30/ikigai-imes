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

type FieldDefinition = {
  id: string;
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  options: { value: string; label: string }[];
  validationRules: {
    minValue: number | null;
    maxValue: number | null;
    regexPattern: string | null;
    errorMessage: string | null;
  }[];
};

type DynamicFormRendererProps = {
  fields: FieldDefinition[];
  defaultValues?: DynamicFormValues;
  onSubmit: (values: { fieldId: string; value: string | number | boolean | null }[]) => Promise<void>;
  submitLabel?: string;
};

export function DynamicFormRenderer({
  fields,
  defaultValues,
  onSubmit,
  submitLabel = "Submit",
}: DynamicFormRendererProps) {
  const schema = buildDynamicFormSchema(fields);
  const form = useForm<DynamicFormValues>({
    resolver: zodResolver(schema) as Resolver<DynamicFormValues>,
    defaultValues: defaultValues ?? getDefaultValues(fields),
  });

  async function handleSubmit(values: DynamicFormValues) {
    await onSubmit(formValuesToSubmissionValues(values));
  }

  function renderField(field: FieldDefinition) {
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
                    value={formField.value === undefined || formField.value === null ? "" : String(formField.value)}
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
                <Select
                  onValueChange={formField.onChange}
                  value={String(formField.value ?? "")}
                >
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
                  <Checkbox
                    checked={!!formField.value}
                    onCheckedChange={formField.onChange}
                  />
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
      <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
        {fields.map(renderField)}
        <Button type="submit">{submitLabel}</Button>
      </form>
    </Form>
  );
}
