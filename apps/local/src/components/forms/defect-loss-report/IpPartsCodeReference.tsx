import { IP_PARTS_DEFECT_CODES } from "@/lib/constants/defect-loss-report";
import { cn } from "@/lib/utils";

const borderClass = "border border-gray-300 dark:border-gray-600";

export function IpPartsCodeReference() {
  return (
    <div className="mb-3 rounded border border-blue-200 bg-blue-50 p-3 dark:border-blue-900 dark:bg-blue-950">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-700 dark:text-gray-300">
        Defect Code/Name Reference
      </p>
      <div className="overflow-x-auto">
        <table className={cn("w-full min-w-[480px] border-collapse text-xs", borderClass)}>
          <thead>
            <tr className="bg-white/60 dark:bg-gray-900/60">
              <th className={cn("w-10 p-1 font-semibold", borderClass)}>No.</th>
              <th className={cn("p-1 text-left font-semibold", borderClass)}>
                Defect Code/Name
              </th>
            </tr>
          </thead>
          <tbody>
            {IP_PARTS_DEFECT_CODES.map((code, index) => (
              <tr key={code}>
                <td className={cn("p-1 text-center tabular-nums", borderClass)}>
                  {index + 1}
                </td>
                <td className={cn("p-1 font-mono text-[11px]", borderClass)}>{code}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
