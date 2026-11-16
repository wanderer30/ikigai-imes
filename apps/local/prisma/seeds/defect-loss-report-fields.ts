import { FieldType } from "@prisma/client";
import {
  DLR_V2_FIELD_LABELS,
  FG_ROWS,
  HEADER_FIELD_LABELS,
  IP_ROWS,
  SHIFT_OPTIONS,
} from "../../src/lib/constants/defect-loss-report";

export type DefectLossFieldDef = {
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  minValue?: number;
  options?: { value: string; label: string }[];
};

const HEADER_FIELDS: DefectLossFieldDef[] = [
  { label: HEADER_FIELD_LABELS.controlNo, fieldType: FieldType.TEXT, isRequired: false },
  { label: HEADER_FIELD_LABELS.datePrepared, fieldType: FieldType.DATE, isRequired: true },
  { label: HEADER_FIELD_LABELS.partName, fieldType: FieldType.TEXT, isRequired: true },
  { label: HEADER_FIELD_LABELS.model, fieldType: FieldType.TEXT, isRequired: false },
  { label: HEADER_FIELD_LABELS.partNumber, fieldType: FieldType.TEXT, isRequired: true },
  { label: HEADER_FIELD_LABELS.lineNo, fieldType: FieldType.TEXT, isRequired: true },
  { label: HEADER_FIELD_LABELS.productionDate, fieldType: FieldType.DATE, isRequired: true },
  {
    label: HEADER_FIELD_LABELS.shift,
    fieldType: FieldType.DROPDOWN,
    isRequired: true,
    options: [...SHIFT_OPTIONS],
  },
];

/** v2 only: captured on the server at the Report Defect click. */
const V2_CAPTURE_FIELDS: DefectLossFieldDef[] = [
  { label: DLR_V2_FIELD_LABELS.reportedAt, fieldType: FieldType.TEXT, isRequired: true },
  { label: DLR_V2_FIELD_LABELS.pmbSlot, fieldType: FieldType.TEXT, isRequired: true },
];

function buildRowFields(prefix: "FG" | "IP", rows: number): DefectLossFieldDef[] {
  const fields: DefectLossFieldDef[] = [];
  for (let n = 1; n <= rows; n++) {
    fields.push(
      { label: `${prefix} ${n} Defect Code/Name`, fieldType: FieldType.TEXT, isRequired: false },
      { label: `${prefix} ${n} Process Name`, fieldType: FieldType.TEXT, isRequired: false },
      {
        label: `${prefix} ${n} Operator/Inspector In-charge`,
        fieldType: FieldType.TEXT,
        isRequired: false,
      },
      {
        label: `${prefix} ${n} Defect Quantity`,
        fieldType: FieldType.NUMBER,
        isRequired: false,
        minValue: 0,
      },
      { label: `${prefix} ${n} Total`, fieldType: FieldType.NUMBER, isRequired: false },
    );
  }
  fields.push({
    label:
      prefix === "FG" ? HEADER_FIELD_LABELS.fgOverallTotal : HEADER_FIELD_LABELS.ipOverallTotal,
    fieldType: FieldType.NUMBER,
    isRequired: false,
  });
  return fields;
}

const SIGN_OFF_FIELDS: DefectLossFieldDef[] = [
  { label: HEADER_FIELD_LABELS.preparedBy, fieldType: FieldType.TEXT, isRequired: false },
  { label: HEADER_FIELD_LABELS.preparedByDate, fieldType: FieldType.DATE, isRequired: false },
  { label: HEADER_FIELD_LABELS.checkedBy, fieldType: FieldType.TEXT, isRequired: false },
  { label: HEADER_FIELD_LABELS.checkedByDate, fieldType: FieldType.DATE, isRequired: false },
  {
    label: HEADER_FIELD_LABELS.reportReceivedBy,
    fieldType: FieldType.TEXT,
    isRequired: false,
  },
  {
    label: HEADER_FIELD_LABELS.reportReceivedByDate,
    fieldType: FieldType.DATE,
    isRequired: false,
  },
];

/** The original (v1) field list, in seed order. */
export function buildDefectLossReportV1Fields(): DefectLossFieldDef[] {
  return [
    ...HEADER_FIELDS,
    ...buildRowFields("FG", FG_ROWS),
    ...buildRowFields("IP", IP_ROWS),
    ...SIGN_OFF_FIELDS,
  ];
}

/** Every v1 field in the same order and with the same rules, plus Reported At and PMB Slot after the header. */
export function buildDefectLossReportV2Fields(): DefectLossFieldDef[] {
  return [
    ...HEADER_FIELDS,
    ...V2_CAPTURE_FIELDS,
    ...buildRowFields("FG", FG_ROWS),
    ...buildRowFields("IP", IP_ROWS),
    ...SIGN_OFF_FIELDS,
  ];
}
