// Reading the words out of his documents (#33 CVs, #34 contracts): PDF, Word (.docx), text, Markdown, RTF.
// - PDF through pdf.js (Mozilla's reader, the one inside Firefox), text only: no drawing, nothing runs from the file.
// - Word .docx is a zip of XML; paragraphs, line breaks, tabs and table cells are kept as lines.
// - Scanned PDFs (pictures of pages) have no words in them: that is said plainly instead of guessing.
const fs = require('fs');
const path = require('path');
const { unzip } = require('./analyst');

const MAX_BYTES = 30 * 1024 * 1024;
const MAX_PAGES = 80;
const READABLE = /\.(pdf|docx|txt|md|rtf|text)$/i;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unxml = s => String(s).replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e] ?? m));

// word/document.xml -> lines. Each <w:p> is a line; <w:tab/> a tab; <w:br/> a new line; table cells joined by " | ".
function docxText(buf) {
  const files = unzip(buf, n => n === 'word/document.xml');
  const xml = files['word/document.xml'];
  if (!xml) throw new Error("That Word file has no text in it I can read. Save it as .docx or PDF and try again.");
  const body = xml.toString('utf8');
  const lines = [];
  // Only the text runs, tabs and breaks of a paragraph, in order; everything else in the XML is layout.
  const para = p => (p.match(/<w:t(?: [^>]*)?>[\s\S]*?<\/w:t>|<w:tab\/>|<w:br[^>]*\/>|<w:cr\/>/g) || [])
    .map(t => t.startsWith('<w:tab') ? '\t' : /^<w:(br|cr)/.test(t) ? '\n' : t.replace(/^<w:t[^>]*>|<\/w:t>$/g, '')).join('');
  // Tables: each row becomes one line with its cells joined.
  const parts = body.split(/(<w:tbl>[\s\S]*?<\/w:tbl>)/);
  for (const part of parts) {
    if (part.startsWith('<w:tbl>')) {
      for (const row of part.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) || []) {
        const cells = (row.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || []).map(c => (c.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || []).map(para).join(' ').trim());
        if (cells.some(Boolean)) lines.push(cells.join(' | '));
      }
    } else for (const p of part.match(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g) || []) lines.push(para(p));
  }
  return unxml(lines.join('\n'));
}

// RTF -> plain text (good enough for letters and simple contracts).
function rtfText(s) {
  return String(s).replace(/\\par[d]?\b ?/g, '\n').replace(/\\'([\da-f]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\{\\\*[^{}]*\}/g, '').replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '').replace(/\\\\/g, '\\');
}

// pdf.js text items -> lines, using each item's position so columns and line breaks come out right.
async function pdfText(buf, { maxPages = MAX_PAGES } = {}) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0, stopAtErrors: false }).promise;
  try {
    const pages = [];
    const n = Math.min(doc.numPages, maxPages);
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      const lines = [];
      let line = '', lastY = null;
      for (const it of tc.items) {
        if (typeof it.str !== 'string') continue;
        const y = Math.round(it.transform[5]);
        if (lastY !== null && Math.abs(y - lastY) > 2 && line.trim()) { lines.push(line.trimEnd()); line = ''; }
        line += it.str;
        if (it.hasEOL) { lines.push(line.trimEnd()); line = ''; }
        lastY = y;
      }
      if (line.trim()) lines.push(line.trimEnd());
      pages.push(lines.join('\n'));
      page.cleanup();
    }
    return { text: pages.join('\n\n'), pages: doc.numPages, cut: doc.numPages > n };
  } finally { try { await doc.destroy(); } catch {} }
}

const tidy = t => String(t || '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

// A file -> { text, pages, name, kind }. Throws a plain-English error when it can't be read.
async function read(file) {
  const name = path.basename(file);
  if (!fs.existsSync(file)) throw new Error(`${name} isn't there any more.`);
  if (/\.doc$/i.test(file)) throw new Error(`${name} is an old Word file. Save it as .docx or PDF and I can read it.`);
  if (!READABLE.test(file)) throw new Error(`${name} isn't a document I can read. I read PDF, Word (.docx) and text files.`);
  const st = fs.statSync(file);
  if (st.size > MAX_BYTES) throw new Error(`${name} is too big for me to read (over 30 MB).`);
  const buf = fs.readFileSync(file);
  let out;
  if (/\.pdf$/i.test(file)) {
    try { out = await pdfText(buf); } catch (e) { throw new Error(/password/i.test(e.message || '') ? `${name} is locked with a password. Open it, save a copy without the password, and try again.` : `I couldn't read ${name}: it may be damaged.`); }
    out = { ...out, kind: 'pdf' };
  } else if (/\.docx$/i.test(file)) out = { text: docxText(buf), pages: 0, kind: 'word' };
  else if (/\.rtf$/i.test(file)) out = { text: rtfText(buf.toString('latin1')), pages: 0, kind: 'text' };
  else out = { text: buf.toString('utf8').replace(/^\uFEFF/, ''), pages: 0, kind: 'text' };
  const text = tidy(out.text);
  if (text.replace(/\s/g, '').length < 20) throw new Error(out.kind === 'pdf' ? `${name} is a scanned picture, not text, so I can't read its words. A text PDF or the Word file will work.` : `${name} is empty.`);
  return { ...out, text, name };
}

// --- writing a simple Word file (offer letters) ------------------------------------------------------
// A stored (uncompressed) zip with the four parts Word needs. Paragraphs: strings, or { text, bold, size, align, gap }.
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function zip(files) {
  const local = [], central = []; let off = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    local.push(h, n, data); central.push(c, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...local, cd, e]);
}
const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function writeDocx(paragraphs, { font = 'Calibri', size = 11 } = {}) {
  const ps = paragraphs.map(p => {
    const o = typeof p === 'string' ? { text: p } : p;
    const runs = String(o.text || '').split('\n').map((l, i) => `${i ? '<w:r><w:br/></w:r>' : ''}<w:r><w:rPr>${o.bold ? '<w:b/>' : ''}${o.size ? `<w:sz w:val="${o.size * 2}"/>` : ''}</w:rPr><w:t xml:space="preserve">${xmlEsc(l)}</w:t></w:r>`).join('');
    return `<w:p><w:pPr><w:spacing w:after="${o.gap ?? 160}"/>${o.align ? `<w:jc w:val="${o.align}"/>` : ''}</w:pPr>${runs}</w:p>`;
  }).join('');
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  return zip([
    ['[Content_Types].xml', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>')],
    ['_rels/.rels', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')],
    ['word/_rels/document.xml.rels', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')],
    ['word/styles.xml', Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/><w:sz w:val="${size * 2}"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>`)],
    ['word/document.xml', Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${ps}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`)]
  ]);
}

module.exports = { read, docxText, rtfText, pdfText, tidy, writeDocx, zip, crc32, READABLE };
