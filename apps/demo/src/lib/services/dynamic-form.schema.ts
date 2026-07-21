/**
 * Re-export shared dynamic form helpers (Prisma FieldType compatible via string enums).
 * Local services still import FieldType from @prisma/client at call sites.
 */
export {
  buildDynamicFormSchema,
  getDefaultValues,
  submissionValuesToFormValues,
  formValuesToSubmissionValues,
  type DynamicFormValues,
  type FieldDefinition,
} from "@mes/shared";
