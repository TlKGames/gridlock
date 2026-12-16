// Each room owns its cases. The browser gets a private copy for the clerk's window.
export interface FineCase {
  id: string;
  jurisdiction: string;
  amount: number;
  collected: number; // cash at arrest
  status: 'due' | 'paid' | 'waived';
}

export const fineBalance = (f: FineCase): number => f.status === 'due' ? f.amount - f.collected : 0;
export const finesDue = (cases?: FineCase[]): number => cases?.reduce((total, f) => total + fineBalance(f), 0) ?? 0;
export const caseLabel = (f: FineCase): string => f.id.slice(0, 8).toUpperCase();
