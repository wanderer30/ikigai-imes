const DEFAULT_DEVELOPER_USERNAMES = ["admin"] as const;

function parseDeveloperUsernames(): Set<string> {
  const fromEnv = process.env.DEVELOPER_USERNAMES?.split(",")
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);

  const names = fromEnv?.length ? fromEnv : [...DEFAULT_DEVELOPER_USERNAMES];
  return new Set(names.map((name) => name.toLowerCase()));
}

export function isDeveloperUsername(username: string | null | undefined): boolean {
  if (!username) return false;
  return parseDeveloperUsernames().has(username.toLowerCase());
}
