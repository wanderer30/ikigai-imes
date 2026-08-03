import { DEFECT_CODES } from "@/lib/constants/defect-loss-report";

export function DefectCodeReference({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <div className="rounded bg-blue-50 p-2 text-xs text-gray-700 dark:bg-blue-950 dark:text-gray-300">
        <p className="mb-1 font-semibold">DEFECT CODE</p>
        <p>{DEFECT_CODES.join("  ·  ")}</p>
        <p className="mt-1 italic">If reject type not listed, select OTH-Other and specify.</p>
      </div>
    );
  }

  return (
    <div className="mb-4 rounded bg-blue-50 p-3 text-xs text-gray-700 dark:bg-blue-950 dark:text-gray-300">
      <p className="mb-1 font-semibold">DEFECT CODE</p>
      <p>{DEFECT_CODES.slice(0, 8).join("  ·  ")}</p>
      <p className="mt-1">{DEFECT_CODES.slice(8).join("  ·  ")}</p>
      <p className="mt-2 italic">If reject type not listed, select OTH-Other and specify.</p>
    </div>
  );
}
