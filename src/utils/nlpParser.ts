import type { Currency, ParsedAiAction, SavingsGoal, TransactionCategory } from '../types';

const CATEGORY_KEYWORDS: Array<{ category: TransactionCategory; words: string[] }> = [
  {
    category: 'Food & Dining',
    words: ['lunch', 'dinner', 'breakfast', 'coffee', 'bento', 'milktea', 'milk tea', '7-11', '7-eleven', 'familymart', 'ramen', 'food', 'eat', 'restaurant', 'cafe', 'night market', 'snack', 'jollibee', 'kain'],
  },
  {
    category: 'Transit & EasyCard',
    words: ['mrt', 'bus', 'uber', 'taxi', 'easycard', 'tpass', 'train', 'hsr', 'grab', 'commute', 'fare', 'gas', 'scooter'],
  },
  {
    category: 'Rent & Utilities',
    words: ['rent', 'electric', 'taipower', 'meralco', 'water', 'wifi', 'internet', 'chunghwa', 'phone', 'mobile', 'bill', 'utility', 'utilities', 'fiber'],
  },
  {
    category: 'School',
    words: ['school', 'tuition', 'university', 'college', 'exam', 'textbook', 'books', 'semester', 'enrollment', 'dorm', 'campus', 'class', 'study', 'stationery', 'baon', 'allowance'],
  },
  {
    category: 'Groceries',
    words: ['grocery', 'groceries', 'px mart', 'carrefour', 'costco', 'supermarket', 'market', 'veggies', 'eggs', 'rice'],
  },
  {
    category: 'Health & Insurance',
    words: ['nhi', 'nhia', 'insurance', 'clinic', 'doctor', 'medicine', 'pharmacy', 'hospital', 'dental', 'vitamin'],
  },
  {
    category: 'Family Support',
    words: ['family', 'parents', 'mama', 'papa', 'nanay', 'tatay', 'allowance', 'padala', 'manila', 'home'],
  },
  {
    category: 'Salary & Bonus',
    words: ['salary', 'paycheck', 'payroll', 'bonus', 'overtime', 'sweldo', 'sahod', 'income', 'earned'],
  },
  {
    category: 'Bank Interest',
    words: ['interest', 'dividend', 'mp2', 'yield', 'seabank', 'maya', 'gotyme', 'ownbank', 'richart'],
  },
  {
    category: 'Shopping',
    words: ['shopee', 'momo', 'pchome', 'clothes', 'shoes', 'uniqlo', 'buy', 'bought', 'shopping', 'gadget', 'lazada'],
  },
  {
    category: 'Leisure',
    words: ['movie', 'cinema', 'netflix', 'spotify', 'game', 'travel', 'flight', 'gym'],
  },
];

function inferCategory(textLower: string, defaultCategory: TransactionCategory): TransactionCategory {
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.words.some((w) => textLower.includes(w))) {
      return entry.category;
    }
  }
  return defaultCategory;
}

function extractAmount(text: string): number | null {
  // Match patterns like "15,000", "185.50", "15k", "nt$ 250", "₱1,200"
  const kMatch = text.match(/(?:nt\$|ntd|twd|php|₱|\$)?\s*(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) {
    const val = Number(kMatch[1]) * 1000;
    if (Number.isFinite(val) && val > 0) return val;
  }

  const numMatch = text.match(/(?:nt\$|ntd|twd|php|₱|\$)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)/i);
  if (numMatch) {
    const val = Number(numMatch[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0) return val;
  }

  return null;
}

function detectCurrency(textLower: string): Currency {
  if (
    textLower.includes('php') ||
    textLower.includes('₱') ||
    textLower.includes('peso') ||
    textLower.includes('pesos') ||
    textLower.includes('manila') ||
    textLower.includes('seabank') ||
    textLower.includes('maya') ||
    textLower.includes('mp2') ||
    textLower.includes('gcash')
  ) {
    // If explicitly mentions NTD/TWD as the source amount (e.g. "sent 15000 ntd to seabank")
    if (textLower.includes('ntd') || textLower.includes('nt$') || textLower.includes('twd')) {
      return 'NTD';
    }
    return 'PHP';
  }
  return 'NTD';
}

function extractIsoDate(text: string, fallbackDate: string): string {
  const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  const dayMatch = text.match(/\bon\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i);
  if (dayMatch) {
    const day = Math.min(28, Math.max(1, Number(dayMatch[1])));
    return `${fallbackDate.slice(0, 7)}-${String(day).padStart(2, '0')}`;
  }
  return fallbackDate;
}

function cleanTitle(raw: string): string {
  const cleaned = raw
    .replace(/^(remind me to|reminder:?|spent|paid|bought|earned|received|got|sent|remitted|transferred|saved|deposited|add|log)\s+/i, '')
    .replace(/(?:nt\$|ntd|twd|php|₱)\s*\d[\d,.]*k?/gi, '')
    .replace(/\b\d[\d,.]*k?\s*(?:ntd|twd|php|pesos?)\b/gi, '')
    .replace(/\b(on|for|at|to|in|from)\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleaned) return raw.trim().slice(0, 48);
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1, 56);
}

export interface LocalParseResult {
  action: ParsedAiAction | null;
  summary: string;
}

/**
 * Deterministic instant natural language parser for offline quick-logging.
 */
export function parseLocalFinanceInput(
  input: string,
  goals: SavingsGoal[] = [],
  todayIso: string = new Date().toISOString().slice(0, 10)
): LocalParseResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { action: null, summary: 'Type a quick note such as "Spent 185 NTD on bento lunch".' };
  }

  const lower = trimmed.toLowerCase();
  const amount = extractAmount(trimmed);
  const currency = detectCurrency(lower);
  const date = extractIsoDate(trimmed, todayIso);

  // 1. Bill Reminder / Task
  if (
    lower.startsWith('remind') ||
    lower.includes('reminder') ||
    lower.includes('due ') ||
    lower.includes('todo') ||
    lower.includes('to-do')
  ) {
    const title = cleanTitle(trimmed);
    const category = inferCategory(lower, 'Rent & Utilities');
    return {
      action: {
        actionType: 'add_task',
        title: title || 'Bill Reminder',
        amount: amount ?? undefined,
        currency,
        category,
        dueDate: date,
        priority: lower.includes('urgent') || lower.includes('rent') || lower.includes('electric') ? 'high' : 'medium',
      },
      summary: `Parsed bill reminder "${title}" (${amount ? `${currency} ${amount.toLocaleString()}` : 'no amount'}, due ${date}).`,
    };
  }

  // 2. Goal Deposit
  if (lower.includes('save') || lower.includes('saved') || lower.includes('deposit') || lower.includes('goal')) {
    const matchedGoal = goals.find((g) => {
      const words = g.title.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
      return words.some((w) => lower.includes(w)) || (g.institution && lower.includes(g.institution.toLowerCase().split(' ')[0]));
    });

    if (matchedGoal && amount) {
      return {
        action: {
          actionType: 'add_goal_deposit',
          title: `Deposit to ${matchedGoal.title}`,
          amount,
          currency: matchedGoal.currency,
          goalId: matchedGoal.id,
          date,
        },
        summary: `Parsed deposit of ${matchedGoal.currency} ${amount.toLocaleString()} toward "${matchedGoal.title}".`,
      };
    }
  }

  if (!amount) {
    return {
      action: null,
      summary: 'Include an amount (for example: "Spent 185 NTD on bento lunch" or "Sent 15000 NTD to Philippines").',
    };
  }

  // 3. Remittance (Taiwan NTD -> Philippines PHP)
  if (
    lower.includes('remit') ||
    lower.includes('padala') ||
    ((lower.includes('sent') || lower.includes('send') || lower.includes('transfer')) &&
      (lower.includes('philippines') || lower.includes('ph') || lower.includes('manila') || lower.includes('seabank') || lower.includes('maya') || lower.includes('bpi') || lower.includes('gcash')))
  ) {
    const title = cleanTitle(trimmed) || 'Remittance to Philippines';
    return {
      action: {
        actionType: 'add_transaction',
        txType: 'remittance',
        title,
        amount,
        currency: 'NTD',
        category: 'Remittance',
        date,
      },
      summary: `Parsed remittance of NT$${amount.toLocaleString()} to Philippines PHP Vault.`,
    };
  }

  // 4. Income
  if (
    lower.includes('salary') ||
    lower.includes('earned') ||
    lower.includes('received') ||
    lower.includes('income') ||
    lower.includes('bonus') ||
    lower.includes('interest') ||
    lower.includes('dividend') ||
    lower.includes('sweldo') ||
    lower.includes('sahod')
  ) {
    const title = cleanTitle(trimmed) || 'Income Entry';
    const category = inferCategory(lower, 'Salary & Bonus');
    return {
      action: {
        actionType: 'add_transaction',
        txType: 'income',
        title,
        amount,
        currency,
        category,
        date,
      },
      summary: `Parsed income "${title}" (+${currency} ${amount.toLocaleString()}).`,
    };
  }

  // 5. Default: Expense
  const title = cleanTitle(trimmed) || 'Expense Entry';
  const category = inferCategory(lower, 'Other');
  return {
    action: {
      actionType: 'add_transaction',
      txType: 'expense',
      title,
      amount,
      currency,
      category,
      date,
    },
    summary: `Parsed expense "${title}" (-${currency} ${amount.toLocaleString()}, ${category}).`,
  };
}
