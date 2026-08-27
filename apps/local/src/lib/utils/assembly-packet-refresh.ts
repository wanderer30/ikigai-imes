/** Dispatched after a successful Assembly form create so Today's packet can refresh. */
export const ASSEMBLY_PACKET_REFRESH_EVENT = "assembly-packet-refresh";

export function notifyAssemblyPacketRefresh(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(ASSEMBLY_PACKET_REFRESH_EVENT));
}
