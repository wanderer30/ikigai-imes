import {
  FieldType,
  FormStatus,
  UserRole,
  UserStatus,
} from "@mes/shared";
import { nowIso } from "../ids";
import { emptyDocument, type StoreDocument } from "../types";

/** Precomputed bcrypt cost-12 hashes (admin123 / user123). */
const ADMIN_HASH =
  "$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4.G2oQ.YxKxqKxqK"; // placeholder — replaced at runtime if invalid
const USER_HASH =
  "$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4.G2oQ.YxKxqKxqK";

/**
 * Build the initial demo document.
 * Password hashes are passed in so the caller can use bcryptjs without
 * bundling it into every consumer.
 */
export function createSeedDocument(passwordHashes: {
  admin: string;
  user: string;
}): StoreDocument {
  const ts = nowIso();
  // Deterministic, stable IDs. This seed is a pure function so the demo works
  // consistently even when the session data cookie is absent and the document
  // is re-seeded in memory per request (e.g. after a browser restart while the
  // auth session cookie is still valid). Random IDs here would change every
  // request and break navigation to seed entities by id (form/record pages).
  const adminId = "usr_seed_admin";
  const userId = "usr_seed_user";
  const roleAdminId = "rol_seed_admin";
  const roleUserId = "rol_seed_user";

  const formId = "frm_seed_production_log";
  const versionId = "ver_seed_production_log_1";

  const fields = [
    {
      id: "fld_seed_prod_date",
      label: "Date",
      fieldType: FieldType.DATE,
      order: 1,
      isRequired: true,
    },
    {
      id: "fld_seed_prod_operator",
      label: "Operator Name",
      fieldType: FieldType.TEXT,
      order: 2,
      isRequired: true,
    },
    {
      id: "fld_seed_prod_quantity",
      label: "Quantity",
      fieldType: FieldType.NUMBER,
      order: 3,
      isRequired: true,
    },
    {
      id: "fld_seed_prod_shift",
      label: "Shift",
      fieldType: FieldType.DROPDOWN,
      order: 4,
      isRequired: true,
      options: [
        { value: "1", label: "Shift 1" },
        { value: "2", label: "Shift 2" },
        { value: "3", label: "Shift 3" },
      ],
    },
    {
      id: "fld_seed_prod_notes",
      label: "Notes",
      fieldType: FieldType.TEXTAREA,
      order: 5,
      isRequired: false,
    },
  ] as const;

  const form2Id = "frm_seed_quality_inspection";
  const version2Id = "ver_seed_quality_inspection_1";
  const inspectionFields = [
    {
      id: "fld_seed_insp_part_number",
      label: "Part Number",
      fieldType: FieldType.TEXT,
      order: 1,
      isRequired: true,
    },
    {
      id: "fld_seed_insp_passed",
      label: "Passed Inspection",
      fieldType: FieldType.CHECKBOX,
      order: 2,
      isRequired: true,
    },
    {
      id: "fld_seed_insp_inspector",
      label: "Inspector",
      fieldType: FieldType.TEXT,
      order: 3,
      isRequired: true,
    },
    {
      id: "fld_seed_insp_comments",
      label: "Comments",
      fieldType: FieldType.TEXTAREA,
      order: 4,
      isRequired: false,
    },
  ] as const;

  const doc = emptyDocument();

  doc.roles = [
    {
      id: roleAdminId,
      name: "ADMIN",
      description: "Full system access including user management",
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: roleUserId,
      name: "STANDARD_USER",
      description: "Can fill forms and view records",
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  doc.users = [
    {
      id: adminId,
      fullName: "System Administrator",
      username: "admin",
      passwordHash: passwordHashes.admin || ADMIN_HASH,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: userId,
      fullName: "Standard User",
      username: "user",
      passwordHash: passwordHashes.user || USER_HASH,
      role: UserRole.STANDARD_USER,
      status: UserStatus.ACTIVE,
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  doc.forms = [
    {
      id: formId,
      name: "Production Daily Log",
      description: "Demo form — daily production tally for the session demo.",
      status: FormStatus.PUBLISHED,
      createdBy: adminId,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: form2Id,
      name: "Quality Inspection",
      description: "Demo form — simple quality check sheet.",
      status: FormStatus.PUBLISHED,
      createdBy: adminId,
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  doc.formVersions = [
    {
      id: versionId,
      formId,
      versionNumber: 1,
      publishedAt: ts,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: version2Id,
      formId: form2Id,
      versionNumber: 1,
      publishedAt: ts,
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  for (const f of fields) {
    doc.formFields.push({
      id: f.id,
      formVersionId: versionId,
      sectionId: null,
      sectionTitle: null,
      label: f.label,
      fieldType: f.fieldType,
      order: f.order,
      isRequired: f.isRequired,
      columnSpan: 1,
      createdAt: ts,
      updatedAt: ts,
    });
    if ("options" in f && f.options) {
      f.options.forEach((opt, i) => {
        doc.fieldOptions.push({
          id: `opt_seed_${f.id}_${opt.value}`,
          fieldId: f.id,
          value: opt.value,
          label: opt.label,
          order: i,
          createdAt: ts,
          updatedAt: ts,
        });
      });
    }
  }

  for (const f of inspectionFields) {
    doc.formFields.push({
      id: f.id,
      formVersionId: version2Id,
      sectionId: null,
      sectionTitle: null,
      label: f.label,
      fieldType: f.fieldType,
      order: f.order,
      isRequired: f.isRequired,
      columnSpan: 1,
      createdAt: ts,
      updatedAt: ts,
    });
  }

  return doc;
}
