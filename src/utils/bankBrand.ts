export type BankBrandId =
  | 'bdo'
  | 'bpi'
  | 'gotyme'
  | 'seabank'
  | 'maya'
  | 'ownbank'
  | 'mp2'
  | 'tonik'
  | 'gcash'
  | 'unionbank'
  | 'metrobank'
  | 'landbank'
  | 'richart'
  | 'bankee'
  | 'linebank'
  | 'ctbc'
  | 'cathay'
  | 'firstbank'
  | 'feemobile'
  | 'philmoney'
  | 'generic';

export interface BankDirectoryEntry {
  id: BankBrandId;
  label: string;
  region: 'PH' | 'TW';
}

export const BANK_QUICK_PICKS: BankDirectoryEntry[] = [
  { id: 'bdo', label: 'BDO', region: 'PH' },
  { id: 'bpi', label: 'BPI', region: 'PH' },
  { id: 'gotyme', label: 'GoTyme Bank', region: 'PH' },
  { id: 'seabank', label: 'SeaBank', region: 'PH' },
  { id: 'maya', label: 'Maya Savings', region: 'PH' },
  { id: 'ownbank', label: 'OwnBank', region: 'PH' },
  { id: 'mp2', label: 'Pag-IBIG MP2', region: 'PH' },
  { id: 'tonik', label: 'Tonik', region: 'PH' },
  { id: 'gcash', label: 'GCash', region: 'PH' },
  { id: 'unionbank', label: 'UnionBank', region: 'PH' },
  { id: 'metrobank', label: 'Metrobank', region: 'PH' },
  { id: 'landbank', label: 'LandBank', region: 'PH' },
  { id: 'richart', label: 'Taishin Richart', region: 'TW' },
  { id: 'linebank', label: 'LINE Bank', region: 'TW' },
  { id: 'bankee', label: 'FEIB Bankee', region: 'TW' },
  { id: 'ctbc', label: 'CTBC Bank', region: 'TW' },
  { id: 'cathay', label: 'Cathay United', region: 'TW' },
  { id: 'firstbank', label: 'First Bank (第一銀行)', region: 'TW' },
];

export function matchSingleBankId(raw: string): BankBrandId {
  const key = raw.toLowerCase().trim();
  if (!key) return 'generic';

  if (/\bbdo\b|banco de oro/.test(key)) return 'bdo';
  if (/\bbpi\b|bank of the philippine/.test(key)) return 'bpi';
  if (key.includes('gotyme') || key.includes('go tyme')) return 'gotyme';
  if (key.includes('seabank') || key.includes('sea bank') || key.includes('maribank')) return 'seabank';
  if (key.includes('maya') || key.includes('paymaya')) return 'maya';
  if (key.includes('ownbank') || key.includes('own bank')) return 'ownbank';
  if (key.includes('mp2') || key.includes('pag-ibig') || key.includes('pagibig')) return 'mp2';
  if (key.includes('tonik')) return 'tonik';
  if (key.includes('gcash') || key.includes('g-cash') || key.includes('gsave')) return 'gcash';
  if (key.includes('unionbank') || key.includes('union bank') || /\bubp?\b/.test(key)) return 'unionbank';
  if (key.includes('metrobank') || key.includes('metro bank')) return 'metrobank';
  if (key.includes('landbank') || key.includes('land bank')) return 'landbank';
  if (key.includes('richart') || key.includes('taishin')) return 'richart';
  if (key.includes('bankee') || key.includes('feib') || key.includes('far eastern')) return 'bankee';
  if (key.includes('line bank') || key.includes('linebank') || /\bline\b/.test(key)) return 'linebank';
  if (key.includes('ctbc') || key.includes('chinatrust')) return 'ctbc';
  if (key.includes('cathay') || key.includes('koko') || key.includes('cube')) return 'cathay';
  if (/first\s*bank|firstbank|firsbank|第一銀行|ileo/.test(key)) return 'firstbank';
  if (/fee\s*mobile|feemobile|fee\s*remit/.test(key)) return 'feemobile';
  if (/phil\s*money|philmoney|\beui\b/.test(key)) return 'philmoney';

  return 'generic';
}

/**
 * Resolves up to 2 unique bank brand IDs when an account name joins multiple banks
 * (for example, "SeaBank + Maya Savings" -> ['seabank', 'maya']).
 */
export function resolveBankIds(nameOrId: string): BankBrandId[] {
  const raw = nameOrId.trim();
  if (!raw) return ['generic'];

  // Split on "+" or "&" or "/" to detect combined vaults like "SeaBank + Maya"
  const parts = raw
    .split(/\s*[+&/]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  const found: BankBrandId[] = [];
  for (const part of parts) {
    const id = matchSingleBankId(part);
    if (id !== 'generic' && !found.includes(id)) {
      found.push(id);
    }
  }

  // Fallback to scanning full text if parts didn't match (e.g., "PH MP2 5-Year")
  if (found.length === 0) {
    const whole = matchSingleBankId(raw);
    return [whole];
  }

  // Special case: "SeaBank / MariBank PH" maps to seabank once (deduped above)
  return found.slice(0, 2);
}
