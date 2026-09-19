import type {
  FieldType,
  FormStatus,
  SubmissionStatus,
  UserRole,
  UserStatus,
} from "@mes/shared";

export type RoleRecord = {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UserRecord = {
  id: string;
  fullName: string;
  username: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
};

export type FormRecord = {
  id: string;
  name: string;
  description: string | null;
  status: FormStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type FormVersionRecord = {
  id: string;
  formId: string;
  versionNumber: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FormSectionRecord = {
  id: string;
  formVersionId: string;
  title: string;
  order: number;
  columns: number;
  createdAt: string;
  updatedAt: string;
};

export type FormFieldRecord = {
  id: string;
  formVersionId: string;
  sectionId: string | null;
  sectionTitle: string | null;
  label: string;
  fieldType: FieldType;
  order: number;
  isRequired: boolean;
  columnSpan: number;
  createdAt: string;
  updatedAt: string;
};

export type FieldOptionRecord = {
  id: string;
  fieldId: string;
  value: string;
  label: string;
  order: number;
  createdAt: string;
  updatedAt: string;
};

export type FieldValidationRuleRecord = {
  id: string;
  fieldId: string;
  minValue: number | null;
  maxValue: number | null;
  regexPattern: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FormSubmissionRecord = {
  id: string;
  formVersionId: string;
  status: SubmissionStatus;
  productionDayKey?: string | null;
  lifecycleStatus?: "ACTIVE" | "ARCHIVED" | null;
  productionLineKey?: string | null;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
};

export type SubmissionValueRecord = {
  id: string;
  submissionId: string;
  fieldId: string;
  value: string;
  createdAt: string;
  updatedAt: string;
};

export type AuditLogRecord = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  entityName: string | null;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  details: unknown;
  ipAddress: string | null;
  createdAt: string;
};

export type StoreDocument = {
  version: 1;
  roles: RoleRecord[];
  users: UserRecord[];
  forms: FormRecord[];
  formVersions: FormVersionRecord[];
  formSections: FormSectionRecord[];
  formFields: FormFieldRecord[];
  fieldOptions: FieldOptionRecord[];
  fieldValidationRules: FieldValidationRuleRecord[];
  formSubmissions: FormSubmissionRecord[];
  submissionValues: SubmissionValueRecord[];
  auditLogs: AuditLogRecord[];
};

export function emptyDocument(): StoreDocument {
  return {
    version: 1,
    roles: [],
    users: [],
    forms: [],
    formVersions: [],
    formSections: [],
    formFields: [],
    fieldOptions: [],
    fieldValidationRules: [],
    formSubmissions: [],
    submissionValues: [],
    auditLogs: [],
  };
}

/** Thrown when session cookies cannot hold more demo data. */
export class DemoStorageFullError extends Error {
  constructor(message = "Demo storage full — refresh the page or use Reset demo to clear data.") {
    super(message);
    this.name = "DemoStorageFullError";
  }
}
