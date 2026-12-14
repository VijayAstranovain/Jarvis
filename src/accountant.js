// Accountant's helper (#25): bills, invoices and GST mails from all his mailboxes into one sheet per month.
// "Put this month's invoices in the sheet" reads the mail (nothing is marked read or changed), pulls out who it is from,
// the invoice number, GSTIN, taxable value, CGST/SGST/IGST and the total, saves any PDF next to the sheet, and writes
// Documents\Jarvis\accounts\GST 2026-12.csv (opens in Excel). Running it again only adds what is new.
// "How much GST did I pay last month?" answers from the sheet. Nothing is sent, paid or filed.
const fs = require('fs');
const path = require('path');

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const pad = n => String(n).padStart(2, '0');

// "this month", "last month", "november", "nov 2025", "2026-11" -> "2026-11". Unknown -> ''.
function monthKey(w, now = Date.now()) {
  const d = new Date(now);
  let y = d.getFullYear(), m = d.getMonth() + 1;
  const s = String(w || 'this').trim().toLowerCase();
  let r;
  if (!s || /^(this|this month|current|now|month)$/.test(s)) return `${y}-${pad(m)}`;
  if (/^(last|last month|previous|previous month)$/.test(s)) { m -= 1; if (!m) { m = 12; y -= 1; } return `${y}-${pad(m)}`; }
  if ((r = s.match(/^(\d{4})-(\d{1,2})$/)) && +r[2] >= 1 && +r[2] <= 12) return `${r[1]}-${pad(r[2])}`;
  if ((r = s.match(/^([a-z]{3,9})\.?(?:\s+'?(\d{2}|\d{4}))?$/))) {
    const i = MONTHS.findIndex(n => n.startsWith(r[1]) && r[1].length >= 3);
    if (i < 0) return '';
    let yy = r[2] ? (r[2].length === 2 ? 2000 + Number(r[2]) : Number(r[2])) : y;
    if (!r[2] && i + 1 > m) yy -= 1;   // "march" in December is this year's; "december" in March is last year's
    return `${yy}-${pad(i + 1)}`;
  }
  return '';
}
const monthName = key => { const [y, m] = String(key).split('-').map(Number); return `${MONTHS[m - 1].replace(/^./, c => c.toUpperCase())} ${y}`; };
// First day of the month and of the next one, for the mail search.
function monthRange(key) {
  const [y, m] = key.split('-').map(Number);
  return { since: new Date(y, m - 1, 1), before: new Date(y, m, 1) };
}

// ---- reading one mail --------------------------------------------------------
const GSTIN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g;
const NUM = /(?:₹|rs\.?|inr|\$|usd|€|eur)?\s*(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i;
const toNum = s => Number(String(s).replace(/,/g, ''));

// The first amount after a label on the same line (skipping rates like "@ 9%" or "18%").
function amountAfter(text, label) {
  const re = new RegExp(label.source, 'gi');
  let m;
  while ((m = re.exec(text))) {
    const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 80).split(/\r?\n/)[0]
      .replace(/\(?@?\s*\d+(?:\.\d+)?\s*%\)?/g, ' ');
    const n = rest.match(NUM);
    if (n && toNum(n[1]) > 0) return toNum(n[1]);
  }
  return null;
}

function currencyOf(text) {
  const inr = (text.match(/₹|\brs\.?\s?\d|\binr\b/gi) || []).length;
  const usd = (text.match(/\$\s?\d|\busd\b/gi) || []).length;
  const eur = (text.match(/€\s?\d|\beur\b/gi) || []).length;
  if (usd > inr && usd >= eur) return 'USD';
  if (eur > inr && eur > usd) return 'EUR';
  return 'INR';
}

const TOTAL = [/grand\s+total/, /total\s+amount(?:\s+(?:payable|paid|due))?/, /invoice\s+(?:total|amount)/, /amount\s+(?:payable|due|paid|charged)/, /(?:you\s+paid|total\s+paid|amount\s+received|net\s+payable)/, /(?<!sub[\s-]?)\btotal\b(?!\s*(?:tax|gst|cgst|sgst|igst|qty|quantity|items?))/];
const TAXABLE = [/taxable\s+(?:value|amount)/, /sub[\s-]?total/, /amount\s+before\s+tax/];

// One mail -> one sheet row (or null when it isn't a bill, invoice, receipt or GST mail).
function parseInvoice(mail = {}) {
  const subject = String(mail.subject || '');
  const text = String(mail.text || '').replace(/ /g, ' ').slice(0, 30000);
  const from = String(mail.from || '');
  const addr = String(mail.fromAddress || '').toLowerCase();
  const pdfs = (mail.attachments || []).filter(a => /\.pdf$/i.test(a.filename || '') || /pdf/i.test(a.contentType || ''));
  const all = subject + '\n' + text;
  const portal = /gst\.gov\.in$|@gst\.gov\.in/.test(addr) || /\bGSTR[-\s]?\d|\bGST\s+(?:return|portal|notice)\b/i.test(subject);
  const looks = /\b(invoice|bill|receipt|tax invoice|gst|gstin|payment (?:received|successful|confirmation)|order (?:confirmation|summary))\b/i.test(all);
  if (!portal && !looks) return null;
  if (/\b(newsletter|unsubscribe from|webinar|% off|sale ends|offer ends)\b/i.test(subject)) return null;

  const cgst = amountAfter(text, /\bCGST\b/), sgst = amountAfter(text, /\b(?:SGST|UTGST)\b/), igst = amountAfter(text, /\bIGST\b/);
  let gst = [cgst, sgst, igst].filter(Boolean).reduce((a, b) => a + b, 0) || null;
  if (!gst) gst = amountAfter(text, /\b(?:total\s+)?(?:gst|tax)\s*(?:amount)?\b(?!\s*(?:in|no|number|registration|invoice|id))/);
  let total = null; for (const l of TOTAL) { total = amountAfter(text, l); if (total) break; }
  if (!total) { const s = subject.match(/(?:₹|rs\.?|inr|\$)\s*(\d[\d,]*(?:\.\d{1,2})?)/i); if (s) total = toNum(s[1]); }
  let taxable = null; for (const l of TAXABLE) { taxable = amountAfter(text, l); if (taxable) break; }
  if (gst && total && gst >= total) gst = null;   // a rate or a wrong line, not the tax
  if (!taxable && total && gst) taxable = Math.round((total - gst) * 100) / 100;

  const inv = (all.match(/\b(?:invoice|inv|bill|receipt|order)\s*(?:no\.?|number|num|#|id)\s*[:.#-]?\s*([A-Z0-9][A-Z0-9\/_.-]{2,29})/i) || [])[1] || '';
  const gstins = [...new Set(all.toUpperCase().match(GSTIN) || [])];
  if (!portal && !total && !pdfs.length) return null;   // talk about bills, but no bill in it

  return {
    id: String(mail.messageId || '') || `${addr}|${inv}|${total}|${mail.date}`,
    date: String(mail.date || '').slice(0, 10),
    from: vendorName(from, addr),
    fromAddress: addr,
    invoiceNo: /\d/.test(inv) ? inv.replace(/[.\-]+$/, '') : '',
    gstin: gstins[0] || '',
    taxable, cgst, sgst, igst, gst, total,
    currency: currencyOf(all),
    kind: portal ? 'GST notice' : /receipt|payment (?:received|successful)/i.test(subject) ? 'receipt' : 'invoice',
    subject: subject.slice(0, 140),
    mailbox: String(mail.mailbox || ''),
    files: pdfs.map(a => a.filename || 'invoice.pdf')
  };
}

function vendorName(from, addr) {
  const name = String(from).replace(/<[^>]*>/, '').replace(/["']/g, '').trim();
  if (name && !/^(no-?reply|billing|invoices?|accounts?|support|notifications?)$/i.test(name)) return name;
  const dom = (addr.split('@')[1] || '').replace(/^(mail|email|billing|e|in|notify|noreply)\./, '').split('.')[0];
  return dom ? dom.charAt(0).toUpperCase() + dom.slice(1) : addr;
}

// ---- the sheet -------------------------------------------------------------------
const COLUMNS = [['Date', 'date'], ['From', 'from'], ['Invoice no', 'invoiceNo'], ['GSTIN', 'gstin'], ['Taxable value', 'taxable'], ['CGST', 'cgst'], ['SGST', 'sgst'], ['IGST', 'igst'], ['GST total', 'gst'], ['Total', 'total'], ['Currency', 'currency'], ['Kind', 'kind'], ['Subject', 'subject'], ['Mailbox', 'mailbox'], ['PDF', 'saved']];
const cell = v => { if (v === null || v === undefined) return ''; const s = Array.isArray(v) ? v.join('; ') : String(v); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"` : s; };
function toCsv(rows) {
  const sorted = rows.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const lines = [COLUMNS.map(c => c[0]).join(',')].concat(sorted.map(r => COLUMNS.map(([, k]) => cell(r[k])).join(',')));
  const t = totals(rows);
  if (t.count) lines.push('', ['Total (INR)', '', `${t.count} bills`, '', t.taxable || '', '', '', '', t.gst || '', t.inr || '', 'INR'].join(','));
  return '﻿' + lines.join('\r\n') + '\r\n';   // the BOM makes Excel read ₹ and Indian names correctly
}

function totals(rows) {
  const bills = rows.filter(r => r.kind !== 'GST notice');
  const inrRows = bills.filter(r => r.currency === 'INR');
  const sum = (l, k) => Math.round(l.reduce((a, r) => a + (Number(r[k]) || 0), 0) * 100) / 100;
  const other = {};
  for (const r of bills) if (r.currency !== 'INR' && r.total) other[r.currency] = Math.round(((other[r.currency] || 0) + r.total) * 100) / 100;
  return { count: bills.length, inr: sum(inrRows, 'total'), gst: sum(inrRows, 'gst'), taxable: sum(inrRows, 'taxable'), other,
    noAmount: bills.filter(r => !r.total).length, notices: rows.filter(r => r.kind === 'GST notice') };
}

const rupees = n => `${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })} rupees`;
function spoken(key, rows, { added = null, folder = '' } = {}) {
  const t = totals(rows);
  const name = monthName(key);
  if (!rows.length) return `No bills or GST mails found for ${name}.`;
  const parts = [];
  if (t.count) {
    let s = `${name}: ${t.count === 1 ? 'one bill' : t.count + ' bills'}`;
    if (t.inr) s += `, ${rupees(t.inr)} in all${t.gst ? `, of which ${rupees(t.gst)} is GST` : ''}`;
    const o = Object.entries(t.other).map(([c, v]) => `${c === 'USD' ? '$' : c === 'EUR' ? '€' : c + ' '}${v.toLocaleString('en-IN')}`);
    if (o.length) s += `${t.inr ? ', plus ' : ', '}${o.join(' and ')} in foreign bills`;
    parts.push(s + '.');
    if (t.noAmount) parts.push(`${t.noAmount === 1 ? 'One has' : t.noAmount + ' have'} the amount only in the PDF; ${t.noAmount === 1 ? "it's" : "they're"} saved beside the sheet.`);
  }
  if (t.notices.length) parts.push(`${t.notices.length === 1 ? 'One mail' : t.notices.length + ' mails'} from the GST portal${t.notices[0].subject ? `, like “${t.notices[0].subject.slice(0, 60)}”` : ''}.`);
  if (added !== null) parts.push(added ? `${added === 1 ? 'One new one' : added + ' new ones'} added to the sheet${folder ? ` in ${folder}` : ''}.` : 'Nothing new since last time.');
  return parts.join(' ');
}

// The month's rows live in a small JSON file (the record); the CSV is written from it every time.
function createLedger({ dir }) {
  const jsonFile = key => path.join(dir, '.data', `${key}.json`);
  const csvFile = key => path.join(dir, `GST ${key}.csv`);
  const load = key => { try { const l = JSON.parse(fs.readFileSync(jsonFile(key), 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } };
  function write(key, rows) {
    fs.mkdirSync(path.dirname(jsonFile(key)), { recursive: true });
    fs.writeFileSync(jsonFile(key), JSON.stringify(rows, null, 1));
    try { fs.writeFileSync(csvFile(key), toCsv(rows)); }
    catch (e) { if (/EBUSY|EPERM/.test(e.code || e.message)) throw new Error(`The ${monthName(key)} sheet is open in Excel. Close it and ask me again.`); throw e; }
  }
  return {
    dir, csvFile, load,
    // Adds rows not already there (same mail, or the same invoice reaching two mailboxes). Returns how many were new.
    add(key, rows) {
      const have = load(key);
      const seen = new Set(have.flatMap(r => [r.id, r.invoiceNo && `${r.fromAddress}|${r.invoiceNo}`].filter(Boolean)));
      const fresh = [];
      for (const r of rows) {
        const k2 = r.invoiceNo && `${r.fromAddress}|${r.invoiceNo}`;
        if (seen.has(r.id) || (k2 && seen.has(k2))) continue;
        seen.add(r.id); if (k2) seen.add(k2);
        fresh.push(r);
      }
      write(key, have.concat(fresh));
      return fresh;
    },
    months() {
      let names = []; try { names = fs.readdirSync(path.join(dir, '.data')); } catch {}
      return names.filter(n => /^\d{4}-\d{2}\.json$/.test(n)).map(n => n.slice(0, 7)).sort().reverse()
        .map(key => { const t = totals(load(key)); return { key, name: monthName(key), count: t.count, inr: t.inr, gst: t.gst, notices: t.notices.length, file: csvFile(key) }; });
    }
  };
}

// The actions. deps: ledger, fetchMails({since, before}) -> [mail with attachments], openPath(file)
function createAccountant({ ledger, fetchMails, openPath = async () => {}, now = () => Date.now() }) {
  const keyOf = w => { const k = monthKey(w, now()); if (!k) throw new Error(`I couldn't tell which month "${w}" is.`); return k; };
  const safe = s => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return {
    async collect({ month = 'this' } = {}) {
      const key = keyOf(month);
      const mails = await fetchMails(monthRange(key));
      const rows = [];
      for (const m of mails) {
        const r = parseInvoice(m);
        if (!r) continue;
        // PDFs go into a folder beside the sheet, named so they sort by date.
        const saved = [];
        for (const a of (m.attachments || []).filter(x => x.content && /\.pdf$/i.test(x.filename || ''))) {
          const folder = path.join(ledger.dir, key);
          fs.mkdirSync(folder, { recursive: true });
          const name = safe(`${r.date} ${r.from} ${a.filename}`).replace(/\.pdf$/i, '') + '.pdf';
          const file = path.join(folder, name);
          if (!fs.existsSync(file)) fs.writeFileSync(file, a.content);
          saved.push(name);
        }
        r.saved = saved;
        rows.push(r);
      }
      const fresh = ledger.add(key, rows);
      return spoken(key, ledger.load(key), { added: fresh.length, folder: 'Documents, Jarvis, accounts' });
    },
    summary({ month = 'this' } = {}) {
      const key = keyOf(month);
      const rows = ledger.load(key);
      if (!rows.length) return `I haven't collected ${monthName(key)} yet. Say "put ${month === 'last' ? 'last' : 'this'} month's invoices in the sheet".`;
      return spoken(key, rows);
    },
    async open({ month = 'this' } = {}) {
      const key = keyOf(month);
      const file = ledger.csvFile(key);
      if (!fs.existsSync(file)) throw new Error(`There's no sheet for ${monthName(key)} yet. Say "put ${monthName(key)} invoices in the sheet" first.`);
      await openPath(file);
      return null;
    }
  };
}

module.exports = { monthKey, monthName, monthRange, parseInvoice, amountAfter, toCsv, totals, spoken, createLedger, createAccountant };
