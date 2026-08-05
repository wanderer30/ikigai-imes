import { DEFECT_CODES } from "@/lib/constants/defect-loss-report";

function parseDefectCode(entry: string): { code: string; description: string } {
  const separator = entry.indexOf(" - ");
  if (separator === -1) return { code: entry, description: "" };
  return {
    code: entry.slice(0, separator),
    description: entry.slice(separator + 3),
  };
}

export function DefectCodeReference() {
  return (
    <div className="mb-4 rounded border border-blue-200 bg-blue-50 p-3 text-xs text-gray-700 dark:border-blue-900 dark:bg-blue-950 dark:text-gray-300">
      <p className="mb-2 font-semibold uppercase tracking-wide">Defect Code</p>
      <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-4">
        {DEFECT_CODES.map((entry) => {
          const { code, description } = parseDefectCode(entry);
          return (
            <div key={entry} className="flex min-w-0 gap-1.5">
              <span className="shrink-0 font-semibold tabular-nums">{code}</span>
              <span className="min-w-0 truncate" title={description}>
                {description}
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 italic">
        If reject type not listed, select OTH-Other and specify.
      </p>
    </div>
  );
}
