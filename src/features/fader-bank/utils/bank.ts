export const bankSize = 8;

export const getBankCount = (totalChannels: number) =>
  Math.max(1, Math.ceil(totalChannels / bankSize));
