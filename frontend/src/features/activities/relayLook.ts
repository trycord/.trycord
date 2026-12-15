/** Convert screen deltas to a rightward camera turn and upward pitch. */
export function relayLookDelta(dx:number, dy:number, sensitivity:number, basis:'camera'|'server') {
  // Rendering yaw advances from +Z toward +X; the wire protocol measures from
  // +X toward +Z. Pitch is already in the same basis on both sides.
  return { yaw:dx*sensitivity*(basis==='camera'?1:-1), pitch:-dy*sensitivity };
}
