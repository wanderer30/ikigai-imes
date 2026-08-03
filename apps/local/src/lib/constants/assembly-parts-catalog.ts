export type AssemblyPartCatalogEntry = {
  no: number;
  partName: string;
  partNumber: string;
  supplier: string;
};

/** Reference catalog for PCR Assembly parts list (Part Name, Part Number, Supplier). */
export const ASSEMBLY_PARTS_CATALOG: AssemblyPartCatalogEntry[] = [
  { no: 1, partName: "AN-BSH/M5/041", partNumber: "7673847500", supplier: "" },
  { no: 2, partName: "W8521L/INR LNS2", partNumber: "680640600", supplier: "" },
  { no: 3, partName: "W8521M/HSG", partNumber: "1828245300", supplier: "" },
  { no: 4, partName: "CAP-BRTH/034", partNumber: "8755920300", supplier: "" },
  { no: 5, partName: "W2109M/PLT", partNumber: "9151781700", supplier: "" },
  { no: 6, partName: "O-RING/10.8-4.8/065", partNumber: "9853111400", supplier: "" },
  { no: 7, partName: "TPS-PN-C/T4-14-CF8/579", partNumber: "20429400", supplier: "" },
  { no: 8, partName: "CDH1289A/P-SAY S-18931B", partNumber: "1296568000", supplier: "" },
  { no: 9, partName: "W8521M/INR LNS1", partNumber: "2538074600", supplier: "" },
  { no: 10, partName: "AS AND GR/M5-52-CF8/489", partNumber: "1873246700", supplier: "" },
  { no: 11, partName: "W8521M/CORD CP1", partNumber: "3089843500", supplier: "" },
  { no: 12, partName: "HOTMELT/M-800-G", partNumber: "2451882500", supplier: "" },
  { no: 13, partName: "W8521M/BKT", partNumber: "3497333400", supplier: "" },
  { no: 14, partName: "W8521M/LNS HL", partNumber: "3686879100", supplier: "" },
  { no: 15, partName: "W8521M/CORD CP2", partNumber: "5292570300", supplier: "" },
  { no: 16, partName: "NUT CLIP 5MM", partNumber: "90677-KAN-T002", supplier: "" },
  { no: 17, partName: "W8521M/EXT", partNumber: "6253543100", supplier: "" },
  { no: 18, partName: "W8521M/REF S-AY", partNumber: "6672709200", supplier: "" },
  { no: 19, partName: "WS-GRIP/5/017", partNumber: "6067069200", supplier: "" },
  { no: 20, partName: "W8521M/CORD CP3", partNumber: "7495498700", supplier: "" },
  { no: 21, partName: "W8521R/INR LNS2", partNumber: "8823406500", supplier: "" },
  { no: 22, partName: "CDH1326A/LDU M/PKG1", partNumber: "7898681600", supplier: "" },
  { no: 23, partName: "CDH1326A/LDU M/PKG2", partNumber: "6766950900", supplier: "" },
];

export const PART_FIELD_NA_VALUE = "N/A";

export const PART_LOT_OR_MARKING_FIELDS = [
  "startLotNo",
  "middleLotNo",
  "endLotNo",
  "regardingMarking",
] as const;
