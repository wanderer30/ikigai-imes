import { cn } from "@/lib/utils";

type ActiveUser = {
  fullName: string;
  count: number;
};

type ActiveUsersListProps = {
  users: ActiveUser[];
};

function getInitials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function ActiveUsersList({ users }: ActiveUsersListProps) {
  const maxCount = users[0]?.count ?? 1;

  if (users.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No submission activity yet
      </p>
    );
  }

  return (
    <ul className="space-y-4">
      {users.map((user, index) => (
        <li key={`${user.fullName}-${index}`} className="flex items-center gap-3">
          <span className="w-5 shrink-0 text-sm font-medium text-muted-foreground">
            {index + 1}.
          </span>
          <div
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
              index === 0
                ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400"
                : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
            )}
          >
            {getInitials(user.fullName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-medium text-foreground">
                {user.fullName}
              </p>
              <span className="shrink-0 text-sm font-semibold text-foreground">
                {user.count}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
              <div
                className="h-full rounded-full bg-blue-500 transition-all"
                style={{ width: `${(user.count / maxCount) * 100}%` }}
              />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ActiveUsersListSkeleton() {
  return (
    <ul className="space-y-4">
      {Array.from({ length: 5 }).map((_, i) => (
        <li key={i} className="flex animate-pulse items-center gap-3">
          <div className="size-5 rounded bg-gray-200 dark:bg-gray-700" />
          <div className="size-8 rounded-full bg-gray-200 dark:bg-gray-700" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-32 rounded bg-gray-200 dark:bg-gray-700" />
            <div className="h-1.5 w-full rounded bg-gray-200 dark:bg-gray-700" />
          </div>
        </li>
      ))}
    </ul>
  );
}
