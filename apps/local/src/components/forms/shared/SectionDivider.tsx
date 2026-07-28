type SectionDividerProps = {
  title: string;
};

export function SectionDivider({ title }: SectionDividerProps) {
  return (
    <div className="mb-4 mt-8 flex items-center gap-3 first:mt-0">
      <span className="whitespace-nowrap text-xs font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500">
        {title}
      </span>
      <div className="h-px flex-1 bg-gray-200 dark:bg-gray-700" />
    </div>
  );
}
