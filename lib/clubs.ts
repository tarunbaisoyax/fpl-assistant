// Shirt colours by club short name. A club we don't know gets a neutral shirt.
type Kit = { body: string; sleeve: string; stripe?: string };

const kits: Record<string, Kit> = {
  ARS: { body: "#d8232a", sleeve: "#ffffff" },
  AVL: { body: "#7a1f3d", sleeve: "#9cc7ea" },
  BOU: { body: "#c8202f", sleeve: "#1b1b1b", stripe: "#1b1b1b" },
  BRE: { body: "#d9252e", sleeve: "#d9252e", stripe: "#ffffff" },
  BHA: { body: "#1f5fbf", sleeve: "#1f5fbf", stripe: "#ffffff" },
  CHE: { body: "#1b46a6", sleeve: "#1b46a6" },
  COV: { body: "#6db9e8", sleeve: "#6db9e8" },
  CRY: { body: "#1d4fa3", sleeve: "#1d4fa3", stripe: "#c9252f" },
  EVE: { body: "#20449c", sleeve: "#ffffff" },
  FUL: { body: "#f4f4f4", sleeve: "#1b1b1b" },
  HUL: { body: "#f3a11f", sleeve: "#1b1b1b", stripe: "#1b1b1b" },
  IPS: { body: "#2458b8", sleeve: "#ffffff" },
  LEE: { body: "#f6f6f6", sleeve: "#f3cf45" },
  LIV: { body: "#b9141f", sleeve: "#b9141f" },
  MCI: { body: "#7fc0ea", sleeve: "#ffffff" },
  MUN: { body: "#cf1f26", sleeve: "#1b1b1b" },
  NEW: { body: "#1f1f1f", sleeve: "#1f1f1f", stripe: "#ffffff" },
  NFO: { body: "#c4161c", sleeve: "#c4161c" },
  TOT: { body: "#fbfbfb", sleeve: "#1a2550" },
  SUN: { body: "#d6212b", sleeve: "#1b1b1b", stripe: "#ffffff" },
};

export const kitFor = (club: string): Kit =>
  kits[club] ?? { body: "#8f9caa", sleeve: "#6f7d8c" };
