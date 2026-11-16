export { formatSubmissionDate, formatRelativeTime } from "@mes/shared";

/** cuid ids start with a timestamp, so the tail is what tells records apart. */
export function shortRecordId(id: string): string {
  return id.length > 8 ? id.slice(-8) : id;
}
