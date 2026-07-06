import { FieldType } from "@prisma/client";
import type { LucideIcon } from "lucide-react";
import {
  AlignLeft,
  Calendar,
  CheckSquare,
  Clock,
  Hash,
  List,
  Text,
} from "lucide-react";

export type SimpleFieldTypeOption = {
  type: FieldType;
  label: string;
  icon: LucideIcon;
  hint?: string;
};

export const SIMPLE_FIELD_TYPES: SimpleFieldTypeOption[] = [
  { type: FieldType.TEXT, label: "Text", icon: Text, hint: "Names, codes, short text" },
  { type: FieldType.NUMBER, label: "Number", icon: Hash, hint: "Quantities, counts" },
  { type: FieldType.DATE, label: "Date", icon: Calendar },
  {
    type: FieldType.TEXT,
    label: "Time",
    icon: Clock,
    hint: "Stored as text (e.g. 08:30)",
  },
  { type: FieldType.DROPDOWN, label: "Dropdown", icon: List, hint: "Pass/Fail, choices" },
  { type: FieldType.CHECKBOX, label: "Checkbox", icon: CheckSquare, hint: "Yes/No toggle" },
  { type: FieldType.TEXTAREA, label: "Text Area", icon: AlignLeft, hint: "Long remarks" },
];

export const QUICK_ADD_SUGGESTIONS: {
  label: string;
  fieldType: FieldType;
  options?: string[];
}[] = [
  { label: "Date", fieldType: FieldType.DATE },
  {
    label: "Shift",
    fieldType: FieldType.DROPDOWN,
    options: ["1st Shift", "2nd Shift", "3rd Shift"],
  },
  { label: "Machine No.", fieldType: FieldType.TEXT },
  { label: "Part Name", fieldType: FieldType.TEXT },
  { label: "Operator", fieldType: FieldType.TEXT },
  { label: "Remarks", fieldType: FieldType.TEXTAREA },
  { label: "Approved By", fieldType: FieldType.TEXT },
];

export const DEFAULT_SIGNOFFS = [
  "Prepared By / Operator",
  "Checked By / Technician",
  "Verified By / Supervisor",
  "Approved By / Manager",
] as const;

export function getSimpleFieldTypeLabel(fieldType: FieldType, isTime = false): string {
  if (isTime) return "Time";
  const match = SIMPLE_FIELD_TYPES.find((t) => t.type === fieldType && t.label !== "Time");
  return match?.label ?? fieldType;
}

export function isTimeField(fieldType: FieldType, label: string): boolean {
  return fieldType === FieldType.TEXT && label.toLowerCase().includes("time");
}
