export function bytes(n) {
  if (n < 1000) return `${n} B`;
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)} KB`;
  return `${(n / 1_000_000).toFixed(n < 100_000_000 ? 2 : 0)} MB`;
}

export function clock(seconds) {
  const tenths = Math.round(Math.max(0, seconds) * 10);
  const minutes = Math.floor(tenths / 600), rest = ((tenths % 600) / 10).toFixed(1);
  return `${minutes}:${rest.padStart(4, '0')}`;
}

export function change(before, after) {
  if (!before) return '';
  const percent = Math.round((1 - after / before) * 100);
  if (percent > 0) return `${percent}% smaller`;
  return percent < 0 ? `${-percent}% larger` : 'same size';
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
