// Held in one place because three callers with three copies is three chances
// for one of them to be written the other way round.
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
