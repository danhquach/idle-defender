export const SKIP_LABEL: string;
export function balanceNeeded(run: { event: string; files: string[]; labels: string[] }): {
  balance: boolean;
  why: string;
  sim?: string[];
  guard?: string[];
};
export function parseLabels(text: string | undefined): string[];
