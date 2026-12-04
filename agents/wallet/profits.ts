export type Position = { units: string; cost: string };
export type Moved = { units: bigint; money: bigint };

export const bought = (held: Position | undefined, { units, money }: Moved): Position => ({ units: (BigInt(held?.units ?? 0) + units).toString(), cost: (BigInt(held?.cost ?? 0) + money).toString() });

export const sold = (held: Position | undefined, { units, money }: Moved): { profit: bigint; left?: Position } => {
  const [own, paid] = [BigInt(held?.units ?? 0), BigInt(held?.cost ?? 0)];
  if (own <= 0n || units <= 0n) return { profit: 0n };
  const known = units < own ? units : own;
  const cost = (paid * known) / own;
  return { profit: (money * known) / units - cost, ...(known < own ? { left: { units: (own - known).toString(), cost: (paid - cost).toString() } } : {}) };
};
