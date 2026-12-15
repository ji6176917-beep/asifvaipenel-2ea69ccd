/** BDT P2P (bKash/Nagad/Rocket) is manual — number + Transaction ID + admin approval — unless the admin turns the automatic gateway on. */
export function p2pAutoOn(settings: { p2p_auto?: boolean | null } | null | undefined): boolean {
  return settings?.p2p_auto === true;
}
