/** Format MB to human label */
export function volumeLabel(mb: number): string {
  if (mb >= 1024) {
    const gb = mb / 1024;
    return gb % 1 === 0 ? `${gb} GB` : `${gb.toFixed(1)} GB`;
  }
  return `${mb} MB`;
}

/** Format GHS price */
export function priceLabel(ghs: number | string): string {
  return `GH₵\u00a0${Number(ghs).toFixed(2)}`;
}
