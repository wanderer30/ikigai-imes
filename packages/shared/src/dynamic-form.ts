import { z } from "zod";
import { FieldType } from "./enums";

export type FieldDefinition = {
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

function buildFieldSchema(field: FieldDefinition): z.ZodTypeAny {
  const rule = field.validationRules[0];
  let schema: z.ZodTypeAny;

  switch (field.fieldType) {
    case FieldType.NUMBER: {
      let numSchema = z.coerce.number({
        error: `${field.label} must be a number`,
      });
      if (rule?.minValue != null) {
        numSchema = numSchema.min(
          rule.minValue,
          rule.errorMessage ?? `${field.label} must be at least ${rule.minValue}`,
        );
      }
      if (rule?.maxValue != null) {
        numSchema = numSchema.max(
          rule.maxValue,
          rule.errorMessage ?? `${field.label} must be at most ${rule.maxValue}`,
        );
      }
      schema = numSchema;
      break;
    }
    case FieldType.CHECKBOX:
      schema = z.boolean();
      break;
    case FieldType.DATE:
      schema = z.string().min(1, `${field.label} is required`);
      break;
    case FieldType.DROPDOWN: {
      const values = field.options.map((o) => o.value);
      if (values.length > 0) {
        schema = z.enum(values as [string, ...string[]], {
          error: `Please select a valid option for ${field.label}`,
        });
      } else {
        schema = z.string();
      }
      break;
    }
    default: {
      let strSchema = z.string();
      if (rule?.regexPattern) {
        try {
          const regex = new RegExp(rule.regexPattern);
          strSchema = strSchema.regex(
            regex,
            rule.errorMessage ?? `${field.label} is invalid`,
          );
        } catch {
          strSchema = z.string();
        }
      }
      schema = strSchema;
    }
  }

  if (field.isRequired) {
    if (field.fieldType === FieldType.CHECKBOX) {
      schema = schema.refine((val) => val === true, {
        message: `${field.label} is required`,
      });
    } else if (field.fieldType === FieldType.NUMBER) {
      schema = schema.refine(
        (val) => val !== null && val !== undefined && !Number.isNaN(val),
        { message: `${field.label} is required` },
      );
    } else {
      schema = schema.refine(
        (val) =>
          val !== null && val !== undefined && String(val).trim() !== "",
        { message: `${field.label} is required` },
      );
    }
  } else {
    schema = schema.optional().nullable();
  }

  return schema;
}

export function buildDynamicFormSchema(fields: FieldDefinition[]) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const field of fields) {
    shape[field.id] = buildFieldSchema(field);
  }
  return z.object(shape);
}

export type DynamicFormValues = Record<
  string,
  string | number | boolean | null | undefined
>;

export function getDefaultValues(fields: FieldDefinition[]): DynamicFormValues {
  const defaults: DynamicFormValues = {};
  for (const field of fields) {
    switch (field.fieldType) {
      case FieldType.CHECKBOX:
        defaults[field.id] = false;
        break;
      case FieldType.NUMBER:
        defaults[field.id] = undefined;
        break;
      default:
        defaults[field.id] = "";
    }
  }
  return defaults;
}

export function submissionValuesToFormValues(
  fields: FieldDefinition[],
  values: { fieldId: string; value: string }[],
): DynamicFormValues {
  const result = getDefaultValues(fields);
  for (const val of values) {
    const field = fields.find((f) => f.id === val.fieldId);
    if (!field) continue;
    switch (field.fieldType) {
      case FieldType.NUMBER:
        result[field.id] = val.value === "" ? undefined : Number(val.value);
        break;
      case FieldType.CHECKBOX:
        result[field.id] = val.value === "true";
        break;
      default:
        result[field.id] = val.value;
    }
  }
  return result;
}

export function formValuesToSubmissionValues(
  values: DynamicFormValues,
): { fieldId: string; value: string | number | boolean | null }[] {
  return Object.entries(values).map(([fieldId, value]) => ({
    fieldId,
    value: value ?? null,
  }));
}
