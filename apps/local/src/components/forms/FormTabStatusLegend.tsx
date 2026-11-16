/** Key for the tab dots; rendered only while at least one tab shows a dot. */
export function FormTabStatusLegend({
  showSubmitted,
  showDraft,
}: {
  showSubmitted: boolean;
  showDraft: boolean;
}) {
  if (!showSubmitted && !showDraft) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-gray-200 px-4 py-2 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
      <span className="font-medium text-gray-600 dark:text-gray-300">Tab dots:</span>
      {showSubmitted ? (
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-green-500" aria-hidden />
          Submitted this session
        </span>
      ) : null}
      {showDraft ? (
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-yellow-400" aria-hidden />
          Unsaved draft on this device
        </span>
      ) : null}
    </div>
  );
}
