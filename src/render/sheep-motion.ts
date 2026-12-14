import type { ResourceNode } from '../game/types';

type SheepAppearance = Pick<ResourceNode, 'kind' | 'hp' | 'amount' | 'sheepMotion'>;
/** Matches the atlas's eight screen-space headings. Legacy poses remain unchanged. */
export function sheepDirection(node: SheepAppearance): number | undefined {
  if (node.kind !== 'sheep' || !(node.hp! > 0) || node.amount <= 0 || !node.sheepMotion) return;
  const dx = Math.cos(node.sheepMotion.facing), dy = Math.sin(node.sheepMotion.facing);
  return (Math.round(Math.atan2((dx + dy) / 2, dx - dy) / (Math.PI * 2) * 8) + 8) % 8;
}

// Presentation cadence, not a validated native frame interval.
export const sheepStep = (node: SheepAppearance, time: number) => sheepDirection(node) !== undefined && node.sheepMotion?.moving ? Math.floor(Math.max(0, time) / .11) : 0;
