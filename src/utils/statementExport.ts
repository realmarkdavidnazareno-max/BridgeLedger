import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { Currency, Transaction } from '../types';
import { formatCurrency, formatMonthLabel, ntdToPhp, phpToNtd } from './finance';

export interface StatementExportOptions {
  transactions: Transaction[];
  periodLabel: string;
  exchangeRate: number;
  openingNtdBalance?: number;
  openingPhpVaultBalance?: number;
  accountHolderName?: string;
  accountSubtitle?: string;
  statementId?: string;
  generatedAt?: Date;
}

export interface StatementRow {
  id: string;
  date: string;
  title: string;
  category: string;
  type: Transaction['type'];
  typeLabel: string;
  currency: Currency;
  amount: number;
  rateUsed: number;
  ntdDelta: number;
  phpDelta: number;
  phpEquivalent: number;
  runningNtdBalance: number;
  runningPhpBalance: number;
  note: string;
}

export interface StatementDataset {
  statementId: string;
  periodLabel: string;
  accountHolderName: string;
  accountSubtitle: string;
  generatedIso: string;
  exchangeRate: number;
  openingNtd: number;
  openingPhp: number;
  totalNtdIn: number;
  totalNtdOut: number;
  totalNtdRemitted: number;
  totalPhpIn: number;
  totalPhpOut: number;
  totalPhpRemittedIn: number;
  closingNtd: number;
  closingPhp: number;
  combinedClosingPhp: number;
  combinedClosingNtd: number;
  rows: StatementRow[];
  remittanceRows: StatementRow[];
}

export function sanitizeExportSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'statement';
}

/**
 * Neutralizes spreadsheet formula prefixes (=, +, -, @, tab, CR) on text fields
 * while leaving numeric amounts formatted strictly as numbers.
 */
export function sanitizeSpreadsheetCell(value: string | undefined | null): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ').trim();
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function getTypeLabel(type: Transaction['type']): string {
  if (type === 'income') return 'Credit / Income';
  if (type === 'remittance') return 'FX Remittance';
  return 'Debit / Expense';
}

export function buildStatementDataset(options: StatementExportOptions): StatementDataset {
  const rate =
    Number.isFinite(options.exchangeRate) && options.exchangeRate > 0
      ? options.exchangeRate
      : 1.82;
  const openingNtd = Number.isFinite(options.openingNtdBalance)
    ? Number(options.openingNtdBalance)
    : 0;
  const openingPhp = Number.isFinite(options.openingPhpVaultBalance)
    ? Number(options.openingPhpVaultBalance)
    : 0;

  const sorted = options.transactions
    .slice()
    .sort((a, b) => {
      const cmp = (a.date || '').localeCompare(b.date || '');
      if (cmp !== 0) return cmp;
      return (a.id || '').localeCompare(b.id || '');
    });

  let runningNtd = openingNtd;
  let runningPhp = openingPhp;
  let totalNtdIn = 0;
  let totalNtdOut = 0;
  let totalNtdRemitted = 0;
  let totalPhpIn = 0;
  let totalPhpOut = 0;
  let totalPhpRemittedIn = 0;

  const rows: StatementRow[] = sorted.map((tx) => {
    const amt = Math.abs(Number(tx.amount) || 0);
    const rateUsed =
      tx.lockedRate && Number.isFinite(tx.lockedRate) && tx.lockedRate > 0
        ? tx.lockedRate
        : rate;

    let ntdDelta = 0;
    let phpDelta = 0;
    let phpEquivalent = 0;

    if (tx.type === 'income') {
      if (tx.currency === 'NTD') {
        ntdDelta = amt;
        totalNtdIn += amt;
        phpEquivalent = ntdToPhp(amt, rateUsed);
      } else {
        phpDelta = amt;
        totalPhpIn += amt;
        phpEquivalent = amt;
      }
    } else if (tx.type === 'expense') {
      if (tx.currency === 'NTD') {
        ntdDelta = -amt;
        totalNtdOut += amt;
        phpEquivalent = ntdToPhp(amt, rateUsed);
      } else {
        phpDelta = -amt;
        totalPhpOut += amt;
        phpEquivalent = amt;
      }
    } else {
      // Remittance transfers funds from Taiwan (NTD) into Philippines Vault (PHP)
      if (tx.currency === 'NTD') {
        const creditedPhp =
          typeof tx.convertedPhpAmount === 'number' &&
          Number.isFinite(tx.convertedPhpAmount) &&
          tx.convertedPhpAmount > 0
            ? tx.convertedPhpAmount
            : ntdToPhp(amt, rateUsed);
        ntdDelta = -amt;
        phpDelta = creditedPhp;
        totalNtdRemitted += amt;
        totalPhpRemittedIn += creditedPhp;
        phpEquivalent = creditedPhp;
      } else {
        phpDelta = -amt;
        totalPhpOut += amt;
        phpEquivalent = amt;
      }
    }

    runningNtd += ntdDelta;
    runningPhp += phpDelta;

    return {
      id: tx.id,
      date: tx.date || '',
      title: tx.title || 'Untitled Entry',
      category: tx.category || 'Other',
      type: tx.type,
      typeLabel: getTypeLabel(tx.type),
      currency: tx.currency,
      amount: amt,
      rateUsed,
      ntdDelta,
      phpDelta,
      phpEquivalent,
      runningNtdBalance: Math.round(runningNtd * 100) / 100,
      runningPhpBalance: Math.round(runningPhp * 100) / 100,
      note: tx.note || '',
    };
  });

  const closingNtd = Math.round(runningNtd * 100) / 100;
  const closingPhp = Math.round(runningPhp * 100) / 100;
  const combinedClosingPhp = Math.round((ntdToPhp(closingNtd, rate) + closingPhp) * 100) / 100;
  const combinedClosingNtd = Math.round(phpToNtd(combinedClosingPhp, rate) * 100) / 100;
  const generated = options.generatedAt ?? new Date();
  const stamp = generated.toISOString().slice(0, 10).replace(/-/g, '');

  return {
    statementId: options.statementId || `BL-${stamp}-${rows.length}`,
    periodLabel: options.periodLabel || formatMonthLabel(generated.toISOString().slice(0, 7)),
    accountHolderName: (options.accountHolderName || 'BudgetLedger Account Holder').trim(),
    accountSubtitle:
      options.accountSubtitle || 'Taiwan (NTD) & Philippines (PHP) Dual-Currency Ledger',
    generatedIso: generated.toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    exchangeRate: rate,
    openingNtd,
    openingPhp,
    totalNtdIn,
    totalNtdOut,
    totalNtdRemitted,
    totalPhpIn,
    totalPhpOut,
    totalPhpRemittedIn,
    closingNtd,
    closingPhp,
    combinedClosingPhp,
    combinedClosingNtd,
    rows,
    remittanceRows: rows.filter((r) => r.type === 'remittance'),
  };
}

function formatSignedNtdPdf(val: number): string {
  if (val === 0) return '-';
  const prefix = val > 0 ? '+' : '-';
  return `${prefix}NT$${Math.round(Math.abs(val)).toLocaleString('en-US')}`;
}

function formatSignedPhpPdf(val: number): string {
  if (val === 0) return '-';
  const prefix = val > 0 ? '+' : '-';
  return `${prefix}PHP ${Math.round(Math.abs(val)).toLocaleString('en-US')}`;
}

function formatBalNtdPdf(val: number): string {
  const prefix = val < 0 ? '-' : '';
  return `${prefix}NT$${Math.round(Math.abs(val)).toLocaleString('en-US')}`;
}

function formatBalPhpPdf(val: number): string {
  const prefix = val < 0 ? '-' : '';
  return `${prefix}PHP ${Math.round(Math.abs(val)).toLocaleString('en-US')}`;
}

/**
 * Exports a formal institutional bank-statement PDF file (`A4` portrait).
 * Uses clean ASCII/standard currency labels (`NT$` and `PHP`) so built-in PDF Helvetica renders crisply.
 */
export function exportBankStatementPdf(options: StatementExportOptions, filenamePrefix?: string): string {
  const dataset = buildStatementDataset(options);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;

  // Institutional Dark Slate Header Band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(14, 165, 233);
  doc.rect(0, 34, pageWidth, 1.4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('BUDGETLEDGER', marginX, 13.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(dataset.accountSubtitle, marginX, 19.5);
  doc.text(`Account Holder: ${dataset.accountHolderName}`, marginX, 25);
  doc.text(`FX Reference: 1 NTD = ${dataset.exchangeRate.toFixed(4)} PHP`, marginX, 30);

  // Right-aligned Statement Metadata
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('ACCOUNT STATEMENT', pageWidth - marginX, 13.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Period: ${dataset.periodLabel}`, pageWidth - marginX, 19.5, { align: 'right' });
  doc.text(`Statement ID: ${dataset.statementId}`, pageWidth - marginX, 25, { align: 'right' });
  doc.text(`Generated: ${dataset.generatedIso}`, pageWidth - marginX, 30, { align: 'right' });

  // Dual-Currency Account Summary Boxes
  const boxTop = 41;
  const boxGap = 4;
  const boxW = (pageWidth - marginX * 2 - boxGap) / 2;
  const boxH = 34;

  // Box 1: Taiwan Living (NTD)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, boxTop, boxW, boxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('TAIWAN LIVING ACCOUNT (NTD)', marginX + 3.5, boxTop + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Opening Balance:', marginX + 3.5, boxTop + 11.5);
  doc.text('Credits / Income:', marginX + 3.5, boxTop + 16.5);
  doc.text('Expenses & FX Out:', marginX + 3.5, boxTop + 21.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Closing NTD Balance:', marginX + 3.5, boxTop + 28.5);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text(formatBalNtdPdf(dataset.openingNtd), marginX + boxW - 3.5, boxTop + 11.5, { align: 'right' });
  doc.setTextColor(5, 150, 105);
  doc.text(`+${formatBalNtdPdf(dataset.totalNtdIn)}`, marginX + boxW - 3.5, boxTop + 16.5, { align: 'right' });
  doc.setTextColor(225, 29, 72);
  doc.text(
    `-${formatBalNtdPdf(dataset.totalNtdOut + dataset.totalNtdRemitted)}`,
    marginX + boxW - 3.5,
    boxTop + 21.5,
    { align: 'right' }
  );
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(formatBalNtdPdf(dataset.closingNtd), marginX + boxW - 3.5, boxTop + 28.5, { align: 'right' });

  // Box 2: Philippines Vault (PHP)
  const box2X = marginX + boxW + boxGap;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(box2X, boxTop, boxW, boxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('PHILIPPINES VAULT ACCOUNT (PHP)', box2X + 3.5, boxTop + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Opening Balance:', box2X + 3.5, boxTop + 11.5);
  doc.text('Credits & Remittances:', box2X + 3.5, boxTop + 16.5);
  doc.text('PH Bills & Expenses:', box2X + 3.5, boxTop + 21.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Closing PHP Balance:', box2X + 3.5, boxTop + 28.5);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text(formatBalPhpPdf(dataset.openingPhp), box2X + boxW - 3.5, boxTop + 11.5, { align: 'right' });
  doc.setTextColor(5, 150, 105);
  doc.text(
    `+${formatBalPhpPdf(dataset.totalPhpIn + dataset.totalPhpRemittedIn)}`,
    box2X + boxW - 3.5,
    boxTop + 16.5,
    { align: 'right' }
  );
  doc.setTextColor(225, 29, 72);
  doc.text(`-${formatBalPhpPdf(dataset.totalPhpOut)}`, box2X + boxW - 3.5, boxTop + 21.5, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(formatBalPhpPdf(dataset.closingPhp), box2X + boxW - 3.5, boxTop + 28.5, { align: 'right' });

  // Combined Position Ribbon
  const ribbonTop = boxTop + boxH + 3.5;
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(186, 230, 253);
  doc.roundedRect(marginX, ribbonTop, pageWidth - marginX * 2, 10, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(3, 105, 161);
  doc.text(
    `COMBINED NET POSITION: ${formatBalPhpPdf(dataset.combinedClosingPhp)} (approx. ${formatBalNtdPdf(dataset.combinedClosingNtd)})`,
    marginX + 3.5,
    ribbonTop + 6.4
  );
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Entries: ${dataset.rows.length}   |   Remitted: ${formatBalNtdPdf(dataset.totalNtdRemitted)}`,
    pageWidth - marginX - 3.5,
    ribbonTop + 6.4,
    { align: 'right' }
  );

  // Detailed Statement Table
  const tableRows = dataset.rows.map((row) => [
    row.date,
    row.note ? `${row.title}\n${row.category} · ${row.note.slice(0, 48)}` : `${row.title}\n${row.category}`,
    row.type === 'income' ? 'CREDIT' : row.type === 'remittance' ? 'FX REMIT' : 'DEBIT',
    formatSignedNtdPdf(row.ntdDelta),
    formatSignedPhpPdf(row.phpDelta),
    formatBalNtdPdf(row.runningNtdBalance),
    formatBalPhpPdf(row.runningPhpBalance),
  ]);

  if (tableRows.length === 0) {
    tableRows.push(['-', 'No transactions recorded in this statement period.', '-', '-', '-', '-', '-']);
  }

  autoTable(doc, {
    startY: ribbonTop + 14,
    margin: { left: marginX, right: marginX, bottom: 18 },
    head: [['Date', 'Description & Category', 'Type', 'NTD Activity', 'PHP Activity', 'NTD Balance', 'PHP Balance']],
    body: tableRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [248, 250, 252],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 20, fontStyle: 'bold' },
      1: { cellWidth: 54 },
      2: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 22, halign: 'right' },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 24, halign: 'right' },
      6: { cellWidth: 24, halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        if (data.column.index === 2) {
          const text = String(data.cell.raw || '');
          if (text === 'CREDIT') data.cell.styles.textColor = [5, 150, 105];
          else if (text === 'FX REMIT') data.cell.styles.textColor = [2, 132, 199];
          else if (text === 'DEBIT') data.cell.styles.textColor = [225, 29, 72];
        }
        if (data.column.index === 3 || data.column.index === 4) {
          const text = String(data.cell.raw || '');
          if (text.startsWith('+')) data.cell.styles.textColor = [5, 150, 105];
          else if (text.startsWith('-NT$') || text.startsWith('-PHP')) {
            data.cell.styles.textColor = [225, 29, 72];
          }
        }
      }
    },
    didDrawPage: () => {
      const pageCount = doc.getNumberOfPages();
      const currentPage = doc.getCurrentPageInfo().pageNumber;
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `BudgetLedger Official Statement · ${dataset.statementId} · Cross-Border Personal Financial Record`,
        marginX,
        pageHeight - 8.5
      );
      doc.text(`Page ${currentPage} of ${pageCount}`, pageWidth - marginX, pageHeight - 8.5, {
        align: 'right',
      });
    },
  });

  const slug = sanitizeExportSlug(filenamePrefix || `budgetledger-statement-${dataset.periodLabel}`);
  const filename = `${slug}.pdf`;
  doc.save(filename);
  return filename;
}

export function buildSpreadsheetSheets(dataset: StatementDataset) {
  const summaryRows: Array<Array<string | number>> = [
    ['BudgetLedger Dual-Currency Financial Statement'],
    ['Statement ID', dataset.statementId],
    ['Statement Period', dataset.periodLabel],
    ['Account Holder', sanitizeSpreadsheetCell(dataset.accountHolderName)],
    ['Generated At', dataset.generatedIso],
    ['Reference FX Rate (1 NTD -> PHP)', Number(dataset.exchangeRate.toFixed(4))],
    [],
    ['Account Summary', 'Taiwan (NTD)', 'Philippines (PHP)'],
    ['Opening Balance', dataset.openingNtd, dataset.openingPhp],
    ['Credits / Income', dataset.totalNtdIn, dataset.totalPhpIn],
    ['FX Remittances (Out NTD / In PHP)', -dataset.totalNtdRemitted, dataset.totalPhpRemittedIn],
    ['Expenses / Bills', -dataset.totalNtdOut, -dataset.totalPhpOut],
    ['Closing Balance', dataset.closingNtd, dataset.closingPhp],
    [],
    ['Combined Net Position (PHP Eq.)', dataset.combinedClosingPhp],
    ['Combined Net Position (NTD Eq.)', dataset.combinedClosingNtd],
    ['Total Transactions', dataset.rows.length],
  ];

  const txHeader = [
    'Date',
    'Type',
    'Description',
    'Category',
    'Currency',
    'Amount',
    'FX Rate',
    'NTD Change',
    'PHP Change',
    'PHP Equivalent',
    'Running NTD Balance',
    'Running PHP Balance',
    'Note',
  ];

  const txData = dataset.rows.map((r) => [
    r.date,
    r.typeLabel,
    sanitizeSpreadsheetCell(r.title),
    sanitizeSpreadsheetCell(r.category),
    r.currency,
    r.amount,
    Number(r.rateUsed.toFixed(4)),
    r.ntdDelta,
    r.phpDelta,
    Math.round(r.phpEquivalent * 100) / 100,
    r.runningNtdBalance,
    r.runningPhpBalance,
    sanitizeSpreadsheetCell(r.note),
  ]);

  const remitHeader = [
    'Date',
    'Description',
    'Sent NTD',
    'Locked Rate',
    'Credited PHP',
    'Note',
  ];

  const remitData = dataset.remittanceRows.map((r) => [
    r.date,
    sanitizeSpreadsheetCell(r.title),
    r.amount,
    Number(r.rateUsed.toFixed(4)),
    Math.round(r.phpDelta * 100) / 100,
    sanitizeSpreadsheetCell(r.note),
  ]);

  return {
    summaryAoA: summaryRows,
    transactionsAoA: [txHeader, ...txData],
    remittancesAoA: [remitHeader, ...remitData],
  };
}

/**
 * Exports a real multi-sheet `.xlsx` workbook compatible with Microsoft Excel and Google Sheets.
 */
export function exportExcelWorkbook(options: StatementExportOptions, filenamePrefix?: string): string {
  const dataset = buildStatementDataset(options);
  const sheets = buildSpreadsheetSheets(dataset);
  const wb = XLSX.utils.book_new();

  const summarySheet = XLSX.utils.aoa_to_sheet(sheets.summaryAoA);
  summarySheet['!cols'] = [{ wch: 34 }, { wch: 20 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  const txSheet = XLSX.utils.aoa_to_sheet(sheets.transactionsAoA);
  txSheet['!cols'] = [
    { wch: 12 },
    { wch: 17 },
    { wch: 28 },
    { wch: 20 },
    { wch: 10 },
    { wch: 13 },
    { wch: 11 },
    { wch: 13 },
    { wch: 13 },
    { wch: 15 },
    { wch: 18 },
    { wch: 18 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, txSheet, 'Transactions');

  const remitSheet = XLSX.utils.aoa_to_sheet(sheets.remittancesAoA);
  remitSheet['!cols'] = [
    { wch: 12 },
    { wch: 28 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, remitSheet, 'Remittances');

  const slug = sanitizeExportSlug(filenamePrefix || `budgetledger-${dataset.periodLabel}`);
  const filename = `${slug}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export function buildGoogleSheetsCsv(options: StatementExportOptions): string {
  const dataset = buildStatementDataset(options);
  const { transactionsAoA } = buildSpreadsheetSheets(dataset);
  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    return `"${str.replace(/"/g, '""')}"`;
  };
  const body = transactionsAoA.map((row) => row.map(escapeCsv).join(',')).join('\r\n');
  return `\uFEFF${body}`;
}

/**
 * Downloads a UTF-8 BOM CSV formatted cleanly for Google Sheets (`File -> Import -> Upload`).
 */
export function exportGoogleSheetsCsv(options: StatementExportOptions, filenamePrefix?: string): string {
  const csv = buildGoogleSheetsCsv(options);
  const dataset = buildStatementDataset(options);
  const slug = sanitizeExportSlug(filenamePrefix || `budgetledger-sheets-${dataset.periodLabel}`);
  const filename = `${slug}.csv`;

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}

export function formatStatementCurrency(amount: number, currency: Currency): string {
  return formatCurrency(amount, currency);
}
