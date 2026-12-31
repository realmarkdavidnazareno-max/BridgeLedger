export const LEGAL_AGREEMENT_VERSION = '2026-12-30-v1';
export const LEGAL_EFFECTIVE_DATE = 'December 30, 2026';
export const LEGAL_APP_NAME = 'BudgetLedger';
export const LEGAL_PROVIDER_NAME = 'Nazareno Finance Industry';
export const LEGAL_JURISDICTION = 'Republic of the Philippines';

export type LegalCategory = 'terms' | 'privacy' | 'laws' | 'security';

export interface LegalArticle {
  id: string;
  articleNumber: string;
  title: string;
  category: LegalCategory;
  lawsReferenced: string[];
  summary: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface LegalAcceptanceRecord {
  ownerId: string;
  version: string;
  agreementHash: string;
  termsAccepted: true;
  privacyAccepted: true;
  financialAndAntiBotAccepted: true;
  humanVerified: true;
  humanVerificationHash: string;
  humanChallengeKind: 'code' | 'math';
  userAgentSummary: string;
  locale: string;
  locked: true;
  acceptedAtIso: string;
  source: 'laptop-server' | 'firestore' | 'local';
}

export interface PhilippineLawSummary {
  citation: string;
  title: string;
  relevance: string;
}

export const PHILIPPINE_LAWS_APPLIED: PhilippineLawSummary[] = [
  {
    citation: 'RA 10173',
    title: 'Data Privacy Act of 2012 & NPC IRR',
    relevance:
      'Governs lawful collection, consent, minimization, encryption, breach notification, and Data Subject rights for personal information.',
  },
  {
    citation: 'RA 8792',
    title: 'Electronic Commerce Act of 2000',
    relevance:
      'Recognizes the legal validity and enforceability of electronic agreements, timestamps, and immutable digital consent records.',
  },
  {
    citation: 'RA 10175',
    title: 'Cybercrime Prevention Act of 2012',
    relevance:
      'Prohibits unauthorized access, scraping, bots, automated interference, fraud, phishing, and unlawful online conduct.',
  },
  {
    citation: 'RA 11765',
    title: 'Financial Products & Services Consumer Protection Act',
    relevance:
      'Frames transparency, fair disclosures, and clear non-advisory boundaries for financial tracking and market information tools.',
  },
  {
    citation: 'RA 7394',
    title: 'Consumer Act of the Philippines',
    relevance:
      'Protects users against deceptive representations and affirms non-waivable statutory consumer safeguards.',
  },
  {
    citation: 'RA 8293',
    title: 'Intellectual Property Code of the Philippines',
    relevance:
      'Protects software, branding, designs, and documentation while confirming users retain ownership of their own entered records.',
  },
  {
    citation: 'RA 386',
    title: 'Civil Code of the Philippines (Obligations & Contracts)',
    relevance:
      'Governs essential elements of valid consent (Arts. 1305, 1318–1320), good-faith performance, and liability boundaries.',
  },
  {
    citation: 'RA 11313',
    title: 'Safe Spaces Act (Bawal Bastos Law)',
    relevance:
      'Guides anti-harassment standards and respectful conduct within Community feeds, comments, direct messages, and group forums.',
  },
];

export const LEGAL_ARTICLES: LegalArticle[] = [
  {
    id: 'article-1',
    articleNumber: 'Article I',
    title: 'Acceptance, Legal Capacity & Binding Electronic Agreement',
    category: 'terms',
    lawsReferenced: ['RA 8792', 'RA 386'],
    summary:
      'Using BudgetLedger requires explicit pre-use acceptance and human verification, forming a valid electronic agreement under Philippine law.',
    paragraphs: [
      `By checking the required consent boxes, completing the human verification check, and selecting "Accept & Permanently Lock," you enter into a binding electronic agreement with ${LEGAL_PROVIDER_NAME} ("Developer," "we," "us") governing your access to and use of ${LEGAL_APP_NAME} ("App," "Service").`,
      'Under Republic Act No. 8792 (Electronic Commerce Act of 2000), electronic agreements, electronic acceptance checkboxes, cryptographic document hashes, and server timestamps carry the same legal effect as handwritten signatures where consent is freely given.',
      'In accordance with the Civil Code of the Philippines (RA 386, Articles 1305 and 1318–1320), you represent that you are at least eighteen (18) years old—or have verifiable legal parental/guardian authority—and possess full legal capacity to enter into this agreement. If you do not agree to every Article below, do not check the boxes and discontinue use of the App.',
    ],
  },
  {
    id: 'article-2',
    articleNumber: 'Article II',
    title: 'Scope of Service & Non-Advisory Financial Disclaimer',
    category: 'terms',
    lawsReferenced: ['RA 11765', 'RA 7394'],
    summary:
      'BudgetLedger is a personal organization tool—not a bank, licensed remittance company, broker, or financial advisor.',
    paragraphs: [
      `${LEGAL_APP_NAME} provides personal budgeting, dual-currency ledger tracking (NTD and PHP), savings goal planning, bill reminders, personal journaling, optional community social features, exchange-rate reference displays, stock market charting analytics, and optional AI-generated market commentary.`,
      'The App is strictly NOT a bank, electronic money issuer (EMI), virtual asset service provider, money remittance operator, licensed broker-dealer, investment house, or tax/legal firm under Bangko Sentral ng Pilipinas (BSP) or Securities and Exchange Commission (SEC) licensing rules. It does not hold, receive, transmit, or custody your actual funds.',
      'All charts, technical indicators, exchange-rate estimates, and AI stock tips are generated strictly for educational and informational planning purposes. They do NOT constitute personalized financial, investment, legal, or tax advice, nor a solicitation to buy or sell any security.',
    ],
  },
  {
    id: 'article-3',
    articleNumber: 'Article III',
    title: 'Data Privacy Notice & Lawful Basis for Processing',
    category: 'privacy',
    lawsReferenced: ['RA 10173'],
    summary:
      'Your personal data is collected and processed in alignment with the Philippine Data Privacy Act of 2012 (RA 10173) and its Implementing Rules.',
    paragraphs: [
      'We respect and protect your personal privacy in accordance with Republic Act No. 10173 (Data Privacy Act of 2012) and the Implementing Rules and Regulations (IRR) issued by the National Privacy Commission (NPC).',
      'We follow three core statutory privacy principles: Transparency (clearly telling you what we collect and why), Legitimate Purpose (using data solely to operate requested App features, security, and legal record-keeping), and Proportionality (minimizing collected data to what is necessary).',
      'Processing relies on your explicit, freely given consent (Sec. 12(a) & Sec. 13(a) of RA 10173), performance of requested account features (Sec. 12(b)), legitimate security and fraud-prevention interests (Sec. 12(f)), and compliance with legal record-keeping duties.',
    ],
  },
  {
    id: 'article-4',
    articleNumber: 'Article IV',
    title: 'Categories of Data, Third-Party Infrastructure & Cross-Border Notice',
    category: 'privacy',
    lawsReferenced: ['RA 10173', 'Taiwan PDPA'],
    summary:
      'Defines what information is processed locally, in cloud storage, and across Taiwan–Philippines infrastructure without selling your financial records.',
    paragraphs: [
      'Depending on the features you choose to use, the App may process: (a) Account identifiers such as display name, username, email address, phone number (if using phone sign-in), and optional avatar; (b) User-entered personal financial records such as budgets, expenses, remittances, savings goals, bills, and journal entries; (c) Optional Community content you publicly post or message to selected members; (d) Security & legal compliance records such as your immutable Terms acceptance record, document SHA-256 hash, timestamp, human-verification token fingerprint, locale, and summarized browser identifier; and (e) Privacy-safe aggregate usage counts.',
      'We DO NOT sell, rent, or trade your personal financial ledger data to advertisers or data brokers.',
      'Cross-Border & Local Storage Notice: Because BudgetLedger supports users operating between Taiwan and the Philippines, your encrypted workspace, media uploads, and optional Community records are persisted on your configured Laptop Database Server disk directory. Where users connect remotely or synchronize across Taiwan and Philippine networks, we acknowledge the principles of Taiwan’s Personal Data Protection Act (PDPA) alongside RA 10173 safeguards.',
    ],
  },
  {
    id: 'article-5',
    articleNumber: 'Article V',
    title: 'Your Rights as a Data Subject',
    category: 'laws',
    lawsReferenced: ['RA 10173'],
    summary:
      'Under Sections 16–18 of RA 10173, you hold enforceable rights regarding your personal information.',
    paragraphs: [
      'Subject to applicable statutory exceptions (including mandatory preservation of accepted legal consent logs), you may exercise the following rights under Republic Act No. 10173:',
    ],
    bullets: [
      'Right to be Informed — Know whether personal data concerning you is being, or has been, processed.',
      'Right to Access — Request reasonable access to the personal data stored in your account.',
      'Right to Rectification — Correct inaccurate or outdated profile details and personal ledger records (excluding immutable accepted legal agreement snapshots, which are preserved as historical proof).',
      'Right to Object — Withdraw consent for optional processing (note: withdrawing core consent may require closing the account).',
      'Right to Erasure or Blocking — Request removal of your account data or personal records when no longer required for legal compliance or security.',
      'Right to Data Portability — Export your own records in electronic format (such as encrypted backups or CSV exports).',
      'Right to Damages & Complaint — Seek indemnification for damages sustained due to unlawful processing, and lodge a complaint with the National Privacy Commission (NPC) of the Philippines.',
    ],
  },
  {
    id: 'article-6',
    articleNumber: 'Article VI',
    title: 'Organizational, Physical & Technical Security Measures',
    category: 'security',
    lawsReferenced: ['RA 10173'],
    summary:
      'Implements encryption in transit, local AES-256-GCM storage encryption, salted hashes, access controls, and breach-response protocols.',
    paragraphs: [
      'In line with Section 20 of RA 10173 and NPC security guidelines, BudgetLedger implements reasonable and appropriate safeguards including HTTPS/TLS encrypted transport, strict owner-scoped cloud database rules, salted cryptographic hashing for PINs and local login passwords, rate limiting on server endpoints, and AES-256-GCM encryption for local device workspace caches.',
      'Encrypted Backup Responsibility: When you export a passphrase-protected backup (.blenc.json), encryption occurs locally on your device. Because we never store your passphrase, we cannot decrypt or recover a lost passphrase.',
      'Personal Data Breach Notification: In the event of a confirmed personal data breach likely to cause real risk of serious harm requiring notification under NPC Circular No. 16-03, affected users and the NPC will be notified promptly within the prescribed statutory window (generally within 72 hours of knowledge/confirmation).',
    ],
  },
  {
    id: 'article-7',
    articleNumber: 'Article VII',
    title: 'Account Credentials, Biometrics & User Vigilance',
    category: 'security',
    lawsReferenced: ['RA 10173', 'RA 10175'],
    summary:
      'You are responsible for safeguarding your passwords, PINs, OTP codes, and unlocked devices.',
    paragraphs: [
      'You agree to maintain the confidentiality of your account password, app-lock PIN, linked Google or phone verification codes, and device biometric settings. Never share OTP codes or backup passphrases with anyone claiming to represent BudgetLedger.',
      'You must promptly notify the Developer if you suspect unauthorized access to your account. We are not liable for losses caused by your voluntary sharing of credentials, unpatched compromised devices, or failure to lock a shared device.',
    ],
  },
  {
    id: 'article-8',
    articleNumber: 'Article VIII',
    title: 'Acceptable Use, Anti-Bot, Anti-Scraping & Anti-AI Automation',
    category: 'security',
    lawsReferenced: ['RA 10175'],
    summary:
      'Automated bots, crawlers, scrapers, unauthorized AI agents, and challenge-bypass attempts are strictly prohibited.',
    paragraphs: [
      'Access to BudgetLedger is restricted exclusively to genuine human users using standard supported browsers or installed app interfaces. Without prior written authorization, you strictly agree NOT to:',
    ],
    bullets: [
      'Use robots, spiders, crawlers, headless browsers, scripts, macros, or automated AI agents to register accounts, accept legal agreements, harvest content, or operate the App.',
      'Attempt to bypass, automate, solve programmatically, replay, or defeat the App’s human verification ("I am not a robot") checks, rate limits, honeypots, or cryptographic signatures.',
      'Probe, scan, reverse-engineer, exploit, or interfere with servers, APIs, cloud security rules, or other users’ private workspaces (conduct punishable under RA 10175 — Cybercrime Prevention Act of 2012).',
      'Send bulk spam, phishing links, malware, forged financial documents, or abusive automated requests to the App or Community.',
    ],
  },
  {
    id: 'article-9',
    articleNumber: 'Article IX',
    title: 'Consumer Protection, FX Quotes & Market Data Disclaimers',
    category: 'laws',
    lawsReferenced: ['RA 11765', 'RA 7394'],
    summary:
      'Exchange rates, bank logos/comparisons, and stock market data are reference estimates subject to third-party delay and real-world fees.',
    paragraphs: [
      'Live NTD/PHP exchange rates, remittance provider comparisons, savings yield estimates, and stock market price series may be delayed, unavailable, or derived from third-party public market feeds. Actual bank and remittance rates depend on spreads, transfer fees, FX cutoffs, and withholding taxes.',
      'Nothing in these Terms waives any non-waivable statutory consumer right you are entitled to under Republic Act No. 11765 or Republic Act No. 7394.',
    ],
  },
  {
    id: 'article-10',
    articleNumber: 'Article X',
    title: 'Community Conduct, Content Safety & Moderation',
    category: 'terms',
    lawsReferenced: ['RA 10175', 'RA 11313'],
    summary:
      'Posts, comments, direct messages, and group forums must stay respectful, truthful, and lawful.',
    paragraphs: [
      'When participating in optional Community features, you remain solely responsible for content you upload or transmit. You must not post unlawful, defamatory, harassing, gender-based offensive (RA 11313 — Safe Spaces Act), sexually explicit, fraudulent, impersonating, or scam/investment-solicitation material.',
      'Administrators reserve the right to review safety reports, remove violating content, revoke community badges, or suspend accounts that breach these rules or endanger other members.',
    ],
  },
  {
    id: 'article-11',
    articleNumber: 'Article XI',
    title: 'Intellectual Property & User Data Ownership',
    category: 'laws',
    lawsReferenced: ['RA 8293'],
    summary:
      'You own the records you enter; BudgetLedger owns its software, design, branding, and compiled documentation.',
    paragraphs: [
      `Under Republic Act No. 8293 (Intellectual Property Code of the Philippines), all software source code, interface layouts, graphics, trade names, custom assistant artwork, and compiled documentation remain the property of ${LEGAL_PROVIDER_NAME} or its respective licensors. Third-party bank logos remain trademarks of their respective institutions and are shown solely for personal account identification.`,
      'You retain full ownership of the personal financial entries, journal notes, and original content you create. You grant us a limited, non-exclusive license to store, encrypt, display, and transmit that content solely to provide the features you activate.',
    ],
  },
  {
    id: 'article-12',
    articleNumber: 'Article XII',
    title: 'Disclaimer of Warranties & Limitation of Liability',
    category: 'terms',
    lawsReferenced: ['RA 386', 'RA 7394'],
    summary:
      'The App is provided "as is" without guarantees of uninterrupted uptime or financial outcomes, within limits permitted by Philippine law.',
    paragraphs: [
      'To the fullest extent permitted by Philippine law, the Service is provided on an "AS IS" and "AS AVAILABLE" basis without warranties of uninterrupted availability, absolute error-free operation, or suitability for commercial accounting, statutory auditing, or securities trading.',
      `${LEGAL_PROVIDER_NAME} shall not be liable for indirect, incidental, or consequential losses arising from investment decisions, remittance rate fluctuations, third-party outages, force majeure events (RA 386, Art. 1174), or reliance on AI-generated educational commentary—except where liability cannot lawfully be excluded under applicable Philippine statutes.`,
    ],
  },
  {
    id: 'article-13',
    articleNumber: 'Article XIII',
    title: 'Immutability of Accepted Agreements & Amendment Versioning',
    category: 'security',
    lawsReferenced: ['RA 8792', 'RA 10173'],
    summary:
      'Once accepted, your agreement record is permanently locked read-only and cannot be edited or deleted.',
    paragraphs: [
      'To preserve verifiable audit integrity under RA 8792, the moment you accept this agreement, a write-once record containing the agreement version, SHA-256 document fingerprint, confirmed consent flags, human-verification proof fingerprint, and server timestamp is permanently locked.',
      'Neither the user interface nor the Laptop Database Server permits an already-accepted agreement record to be edited, unchecked, overwritten, or deleted by the user.',
      'If material updates are introduced in the future, they will be published under a NEW version identifier without altering your prior locked record. You will be asked to review and accept the new version before continuing access.',
    ],
  },
  {
    id: 'article-14',
    articleNumber: 'Article XIV',
    title: 'Governing Law, Dispute Resolution, Severability & Contact',
    category: 'laws',
    lawsReferenced: ['RA 386', 'RA 10173', 'RA 8792'],
    summary:
      'Governed by the laws of the Republic of the Philippines, with good-faith dispute resolution and NPC complaint rights preserved.',
    paragraphs: [
      'This Agreement shall be governed by and construed exclusively in accordance with the laws of the Republic of the Philippines, without regard to conflict-of-laws principles.',
      'Before initiating formal proceedings, both parties agree to attempt good-faith informal resolution within thirty (30) calendar days. Any unresolved dispute shall be brought before the proper courts of competent jurisdiction in the Republic of the Philippines, without impairing a Data Subject’s statutory right to file a complaint directly with the National Privacy Commission (NPC).',
      'Severability: If any provision of this Agreement is declared invalid or unenforceable by a Philippine court of competent jurisdiction, the remaining provisions shall continue in full force and effect.',
      `Privacy & Legal Inquiries: Contact ${LEGAL_PROVIDER_NAME} through the in-app Help & Support center regarding data privacy requests, account inquiries, or compliance questions.`,
    ],
  },
];

export const LEGAL_LAWYER_REVIEW_NOTE =
  'Notice: These articles are structured around key Philippine data privacy, e-commerce, cybercrime, and consumer protection laws for operational readiness. Before formal commercial launch or regulated financial deployment, have a licensed Philippine attorney review and tailor this document to your exact business registration, Data Protection Officer (DPO) contact details, and NPC registration status.';

const LOCAL_LEGAL_KEY_PREFIX = 'bridgeledger_legal_agreement_v2_';

function sanitizeUidForStorage(uid: string): string {
  const cleaned = uid.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || 'guest';
}

function getLocalLegalStorageKey(uid: string): string {
  return `${LOCAL_LEGAL_KEY_PREFIX}${sanitizeUidForStorage(uid)}`;
}

export function getCanonicalAgreementText(): string {
  return JSON.stringify({
    version: LEGAL_AGREEMENT_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    provider: LEGAL_PROVIDER_NAME,
    jurisdiction: LEGAL_JURISDICTION,
    articles: LEGAL_ARTICLES.map((a) => ({
      articleNumber: a.articleNumber,
      title: a.title,
      lawsReferenced: a.lawsReferenced,
      paragraphs: a.paragraphs,
      bullets: a.bullets ?? [],
    })),
  });
}

function fallbackDeterministicHex64(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  let h3 = 0x85ebca6b;
  let h4 = 0xc2b2ae35;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x27d4eb2d) >>> 0;
    h3 = Math.imul(h3 ^ (c * 31), 0x165667b1) >>> 0;
    h4 = Math.imul(h4 ^ (c ^ (i << 3)), 0x9e3779b9) >>> 0;
  }
  const part = (n: number) => n.toString(16).padStart(8, '0');
  return `${part(h1)}${part(h2)}${part(h3)}${part(h4)}${part(h1 ^ h3)}${part(h2 ^ h4)}${part(h1 ^ h2)}${part(h3 ^ h4)}`;
}

export async function computeAgreementHash(): Promise<string> {
  const canonical = getCanonicalAgreementText();
  try {
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const bytes = new TextEncoder().encode(canonical);
      const digest = await window.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fallback below
  }
  return fallbackDeterministicHex64(canonical);
}

export function getUserAgentSummary(): string {
  if (typeof navigator === 'undefined' || !navigator.userAgent) return 'web';
  return navigator.userAgent.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 140) || 'web';
}

export function getClientLocale(): string {
  if (typeof navigator === 'undefined' || !navigator.language) return 'en-PH';
  return navigator.language.trim().slice(0, 24) || 'en-PH';
}

export function isValidAcceptanceRecord(
  raw: unknown,
  expectedVersion: string = LEGAL_AGREEMENT_VERSION
): raw is LegalAcceptanceRecord {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.ownerId === 'string' &&
    r.ownerId.length > 0 &&
    r.version === expectedVersion &&
    typeof r.agreementHash === 'string' &&
    /^[a-f0-9]{64}$/.test(r.agreementHash) &&
    r.termsAccepted === true &&
    r.privacyAccepted === true &&
    r.financialAndAntiBotAccepted === true &&
    r.humanVerified === true &&
    typeof r.humanVerificationHash === 'string' &&
    r.humanVerificationHash.length >= 16 &&
    (r.humanChallengeKind === 'code' || r.humanChallengeKind === 'math') &&
    r.locked === true &&
    typeof r.acceptedAtIso === 'string' &&
    r.acceptedAtIso.length >= 10
  );
}

export function loadLocalLegalAcceptance(
  uid: string,
  version: string = LEGAL_AGREEMENT_VERSION
): LegalAcceptanceRecord | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(getLocalLegalStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isValidAcceptanceRecord(parsed, version) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Write-once local save: refuses to overwrite or mutate an already-accepted
 * immutable record for the same user and agreement version.
 */
export function saveImmutableLocalLegalAcceptance(
  uid: string,
  record: LegalAcceptanceRecord
): LegalAcceptanceRecord {
  const existing = loadLocalLegalAcceptance(uid, record.version);
  if (existing) {
    return existing;
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(getLocalLegalStorageKey(uid), JSON.stringify(record));
    }
  } catch {
    // ignore quota / private mode storage errors
  }
  return record;
}

export function formatLegalTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 19);
  return d.toLocaleString('en-PH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}
