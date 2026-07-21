import { FieldType } from "@prisma/client";
import type { FormSectionInput } from "@/lib/validation/form.schema";

export interface FieldTemplate {
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  columnSpan: number;
  options?: string[];
}

export interface SectionTemplate {
  title: string;
  columns: 1 | 2 | 3 | 4;
  fields: FieldTemplate[];
}

export interface FormTemplate {
  id: string;
  name: string;
  description: string;
  icon: "FilePlus" | "ClipboardList" | "ClipboardCheck" | "Factory" | "Clock";
  sections: SectionTemplate[];
}

function dropdownField(
  label: string,
  options: string[],
  isRequired = false,
  columnSpan = 1,
): FieldTemplate {
  return { label, fieldType: FieldType.DROPDOWN, isRequired, columnSpan, options };
}

function textField(
  label: string,
  isRequired = false,
  columnSpan = 1,
): FieldTemplate {
  return { label, fieldType: FieldType.TEXT, isRequired, columnSpan };
}

function dateField(label: string, isRequired = false, columnSpan = 1): FieldTemplate {
  return { label, fieldType: FieldType.DATE, isRequired, columnSpan };
}

function numberField(label: string, isRequired = false, columnSpan = 1): FieldTemplate {
  return { label, fieldType: FieldType.NUMBER, isRequired, columnSpan };
}

function textareaField(label: string, isRequired = false, columnSpan = 1): FieldTemplate {
  return { label, fieldType: FieldType.TEXTAREA, isRequired, columnSpan };
}

const PASS_FAIL_NA = ["Pass", "Fail", "N/A"];
const SHIFTS = ["1st", "2nd", "3rd"];

export const FORM_TEMPLATES: FormTemplate[] = [
  {
    id: "blank",
    name: "Blank Form",
    description: "Start from scratch with an empty form",
    icon: "FilePlus",
    sections: [
      {
        title: "General",
        columns: 1,
        fields: [],
      },
    ],
  },
  {
    id: "simple-log",
    name: "Simple Log Sheet",
    description: "Basic header info + data rows + sign-off",
    icon: "ClipboardList",
    sections: [
      {
        title: "Header",
        columns: 2,
        fields: [
          dateField("Date", true),
          textField("Shift"),
          textField("Prepared By"),
          textField("Department"),
        ],
      },
      {
        title: "Log Entries",
        columns: 1,
        fields: [
          textField("Item"),
          numberField("Quantity"),
          textareaField("Remarks"),
        ],
      },
      {
        title: "Sign-off",
        columns: 3,
        fields: [
          textField("Prepared By"),
          textField("Checked By"),
          textField("Approved By"),
        ],
      },
    ],
  },
  {
    id: "inspection",
    name: "Inspection Sheet",
    description: "Header + checklist items + findings + sign-off",
    icon: "ClipboardCheck",
    sections: [
      {
        title: "Header",
        columns: 2,
        fields: [
          dateField("Date", true),
          textField("Inspector"),
          textField("Department"),
          textField("Equipment/Item"),
        ],
      },
      {
        title: "Inspection Items",
        columns: 2,
        fields: [
          textField("Item 1"),
          dropdownField("Result 1", PASS_FAIL_NA),
          textField("Item 2"),
          dropdownField("Result 2", PASS_FAIL_NA),
          textField("Item 3"),
          dropdownField("Result 3", PASS_FAIL_NA),
          textField("Item 4"),
          dropdownField("Result 4", PASS_FAIL_NA),
          textField("Item 5"),
          dropdownField("Result 5", PASS_FAIL_NA),
        ],
      },
      {
        title: "Findings & Remarks",
        columns: 1,
        fields: [
          textareaField("Findings"),
          textareaField("Corrective Action"),
        ],
      },
      {
        title: "Sign-off",
        columns: 2,
        fields: [
          textField("Inspector Signature"),
          textField("Supervisor Approval"),
        ],
      },
    ],
  },
  {
    id: "production",
    name: "Production Record",
    description: "Production run header + output data + quality summary + sign-off",
    icon: "Factory",
    sections: [
      {
        title: "Production Info",
        columns: 4,
        fields: [
          dateField("Date", true),
          textField("Shift"),
          textField("Machine No."),
          textField("Part Name"),
          textField("Part Number"),
          textField("Operator"),
          textField("Start Time"),
          textField("End Time"),
        ],
      },
      {
        title: "Output Data",
        columns: 3,
        fields: [
          numberField("Total Produced"),
          numberField("OK Quantity"),
          numberField("Defect Quantity"),
          numberField("Scrap"),
          textField("Yield %"),
        ],
      },
      {
        title: "Remarks",
        columns: 1,
        fields: [textareaField("Remarks")],
      },
      {
        title: "Sign-off",
        columns: 3,
        fields: [
          textField("Operator"),
          textField("Technician"),
          textField("Supervisor"),
        ],
      },
    ],
  },
  {
    id: "shift-report",
    name: "Shift Report",
    description: "Shift-based production summary with notes",
    icon: "Clock",
    sections: [
      {
        title: "Shift Info",
        columns: 3,
        fields: [
          dateField("Date", true),
          dropdownField("Shift", SHIFTS),
          textField("Supervisor"),
        ],
      },
      {
        title: "Production Summary",
        columns: 2,
        fields: [
          numberField("Plan Quantity"),
          numberField("Actual Quantity"),
          numberField("Downtime (minutes)"),
          textField("Reason for Downtime"),
        ],
      },
      {
        title: "Quality",
        columns: 2,
        fields: [
          numberField("Total Defects"),
          textareaField("Defect Details"),
        ],
      },
      {
        title: "Sign-off",
        columns: 2,
        fields: [
          textField("Shift Supervisor"),
          textField("Manager"),
        ],
      },
    ],
  },
];

export function getFormTemplateById(templateId: string): FormTemplate | undefined {
  return FORM_TEMPLATES.find((t) => t.id === templateId);
}

export function countTemplateSections(template: FormTemplate): number {
  return template.sections.length;
}

export function countTemplateFields(template: FormTemplate): number {
  return template.sections.reduce((sum, s) => sum + s.fields.length, 0);
}

export function templateToFormSections(template: FormTemplate): FormSectionInput[] {
  return template.sections.map((section, sectionIdx) => ({
    title: section.title,
    order: sectionIdx,
    columns: section.columns,
    fields: section.fields.map((field, fieldIdx) => ({
      label: field.label,
      fieldType: field.fieldType,
      order: fieldIdx,
      isRequired: field.isRequired,
      columnSpan: field.columnSpan,
      options:
        field.options?.map((opt, i) => ({
          value: opt,
          label: opt,
          order: i,
        })) ?? [],
      validation: null,
    })),
  }));
}
