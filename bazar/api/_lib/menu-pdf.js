// Draws the product menu as a real PDF file (A4). Used by /menu.pdf.
const path = require('path');
const sharp = require('sharp');

const MM = 72 / 25.4, W = 210 * MM, H = 297 * MM, M = 12 * MM, GAP = 3.5 * MM, COLS = 4;
const CW = (W - 2 * M - (COLS - 1) * GAP) / COLS, PH = 29 * MM, PAD = 3.4 * MM;
const BOTTOM = H - 11 * MM;
const C = { green: '#17402a', ink: '#1d2b1f', cream: '#f7f0dc', sand: '#f3ead2', orange: '#e2762b', price: '#c4581a', soft: '#5d6a5f', line: '#ebe3cf', rule: '#e0d4b4', muted: '#8a7a55' };
const font = f => path.join(__dirname, '..', '_fonts', f);
const FONTS = {
  p5: font('Poppins-500.ttf'), p6: font('Poppins-600.ttf'), p7: font('Poppins-700.ttf'), p8: font('Poppins-800.ttf'),
  m5: font('NotoMl-500.ttf'), m7: font('NotoMl-700.ttf'),
};
const WORDMARK = path.join(__dirname, '..', '..', 'assets', 'brand', 'wordmark-light.png');
const WA_ICON = 'M16 6.5a9.4 9.4 0 0 0-8.1 14.2L6.6 25.5l4.9-1.3A9.4 9.4 0 1 0 16 6.5zm0 17.2c-1.5 0-2.9-.4-4.1-1.1l-.3-.2-2.9.8.8-2.8-.2-.3A7.8 7.8 0 1 1 16 23.7zm4.3-5.8c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1l-.7.9c-.1.2-.3.2-.5.1a6.4 6.4 0 0 1-3.2-2.8c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.7-1.7c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 4.9 4.9 0 0 0 1 2.6c.1.2 1.7 2.6 4.1 3.6 1.5.7 2.1.7 2.9.6.5-.1 1.4-.6 1.6-1.1.2-.6.2-1 .1-1.1l-.6-.3z';

const money = n => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const qty = p => [p.quantity_value, ({ piece: 'pcs' })[p.quantity_unit] || p.quantity_unit].filter(Boolean).join(' ');

// One small JPEG per product. A photo that fails to load leaves its box empty; the menu is still made.
async function photo(url) {
  if (!/^https:\/\//.test(url || '')) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    return await sharp(Buffer.from(await r.arrayBuffer())).rotate().flatten({ background: '#fff' })
      .resize(420, 420, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  } catch { return null; }
}

async function menuPdf(catalog) {
  // import(), not require(): part of pdfkit is an ES module, and Vercel refuses to require() those.
  const { default: PDFDocument } = await import('pdfkit');
  const { categories, products, display } = catalog;
  const photos = new Map(await Promise.all(products.map(async p => [p.id, await photo(p.images[0])])));
  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, info: { Title: 'Bazar product menu', Author: 'Bazar by clickfor.in' } });
  const chunks = []; doc.on('data', c => chunks.push(c));
  const done = new Promise((res, rej) => { doc.on('end', () => res(Buffer.concat(chunks))); doc.on('error', rej); });
  Object.entries(FONTS).forEach(([k, f]) => doc.registerFont(k, f));

  // Text can mix Malayalam and English, and each needs its own font: split into runs.
  const runs = (s, w) => (s.match(/[\u0D00-\u0D7F\u200c\u200d]+|[^\u0D00-\u0D7F\u200c\u200d]+/g) || [])
    .map(t => ({ t, f: /[\u0D00-\u0D7F]/.test(t) ? (w >= 6 ? 'm7' : 'm5') : 'p' + w }));
  const width = (s, w, size, o) => runs(s, w).reduce((n, r) => n + doc.font(r.f).fontSize(size).widthOfString(r.t, o), 0);
  const put = (s, x, base, w, size, color, o = {}) => {
    runs(s, w).forEach(r => { doc.font(r.f).fontSize(size).fillColor(color).text(r.t, x, base, { ...o, lineBreak: false, baseline: 'alphabetic' }); x += doc.widthOfString(r.t, o); });
    return x;
  };
  const wrap = (s, w, size, max) => {
    const out = []; let line = '';
    for (const word of String(s).trim().split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (line && width(next, w, size) > max) { out.push(line); line = word; } else line = next;
    }
    if (line) out.push(line);
    return out;
  };

  // Name lines for a product, following Admin → Products → "Names in the downloaded menu".
  const names = p => {
    const mode = display.menu_names, inner = CW - 2 * PAD, ml = p.name_ml;
    // A single word too long for the box makes that name a little smaller, so it never runs past the edge.
    const fit = (s, w, size) => Math.min(size, size * inner / Math.max(1, ...String(s).trim().split(/\s+/).map(t => width(t, w, size))) * .99);
    const lines = (s, w, size, h, c) => { const z = fit(s, w, size); return wrap(s, w, z, inner).map(t => ({ t, w, s: z, h, c })); };
    const big = s => lines(s, 7, 12, 16, C.ink);
    const small = s => lines(s, 5, 9, 12, C.soft);
    if (mode === 'en' || !ml) return big(p.name);
    if (mode === 'mlonly') return big(ml);
    return mode === 'both' ? [...big(p.name), ...small(ml)] : [...big(ml), ...small(p.name)];
  };

  let y = 0;
  const newPage = () => { doc.addPage({ size: 'A4', margin: 0 }); y = 10 * MM; };

  // Header
  const HH = 41 * MM;
  doc.rect(0, 0, W, HH).fill(C.green);
  doc.save().rect(0, 0, W, HH).clip().circle(W - 10 * MM, 10 * MM, 40 * MM).fill(C.orange).restore();
  put('clickfor.in', M, 13 * MM, 7, 11, C.cream);
  doc.image(WORDMARK, M, 15.5 * MM, { height: 12 * MM });
  put('ONLINE STORE', M, 32.5 * MM, 6, 7.5, C.cream, { characterSpacing: 3.1 });
  const right = (s, base, w, size) => put(s, W - M - width(s, w, size), base, w, size, C.cream);
  right('PRODUCT MENU', 20.5 * MM, 8, 20);
  right('Homemade & daily essentials · Milky | Salsha', 26.5 * MM, 5, 8.5);
  y = HH + 5 * MM;

  // Contact bar: both parts can be tapped in the PDF.
  const phone = 'Order on WhatsApp: 8086 7777 90', site = 'www.clickfor.in', ic = 5 * MM;
  doc.roundedRect(M, y, W - 2 * M, 11 * MM, 3 * MM).fill(C.sand);
  const wp = width(phone, 6, 10), ws = width(site, 6, 10), total = ic + 6 + wp + 40 + ws, base = y + 6.8 * MM;
  let x = (W - total) / 2;
  doc.save().translate(x, y + 3 * MM).scale(ic / 32).circle(16, 16, 15).fill('#25D366').path(WA_ICON).fill('#fff').restore();
  put(phone, x + ic + 6, base, 6, 10, C.ink);
  doc.link(x, y, ic + 6 + wp, 11 * MM, 'https://wa.me/918086777790');
  put('·', x + ic + 6 + wp + 18, base, 6, 10, C.ink);
  put(site, x + total - ws, base, 6, 10, C.ink);
  doc.link(x + total - ws, y, ws, 11 * MM, 'https://www.clickfor.in/products');
  y += 15.5 * MM;

  const heading = (cat, n, contd) => {
    const end = put(cat.name + (contd ? ' (contd.)' : ''), M, y + 5 * MM, 7, 12.5, C.green);
    const t = n + (n > 1 ? ' items' : ' item'), tw = width(t, 5, 8);
    put(t, W - M - tw, y + 5 * MM, 5, 8, C.muted);
    doc.moveTo(end + 9, y + 3.6 * MM).lineTo(W - M - tw - 9, y + 3.6 * MM).lineWidth(1.1).stroke(C.rule);
    y += 9 * MM;
  };

  categories.forEach(cat => {
    const ps = products.filter(p => p.category.id === cat.id);
    for (let i = 0; i < ps.length; i += COLS) {
      const row = ps.slice(i, i + COLS).map(p => ({ p, n: names(p) }));
      const th = Math.max(...row.map(({ p, n }) => n.reduce((a, l) => a + l.h, 0) + (p.in_stock ? 0 : 15)));
      const h = PH + 3.4 * MM + th + 9.5 * MM;
      // A category heading always stays with its first row of products.
      if (y + h + (i ? 0 : 9 * MM) > BOTTOM) { newPage(); if (i) heading(cat, ps.length, true); }
      if (!i) heading(cat, ps.length);
      row.forEach(({ p, n }, k) => {
        const cx = M + k * (CW + GAP), img = photos.get(p.id);
        if (img) doc.image(img, cx + 1.5 * MM, y + 1.5 * MM, { fit: [CW - 3 * MM, PH - 3 * MM], align: 'center', valign: 'center' });
        doc.moveTo(cx, y + PH).lineTo(cx + CW, y + PH).lineWidth(.8).stroke('#f2ecdc');
        doc.roundedRect(cx, y, CW, h, 3 * MM).lineWidth(.9).stroke(C.line);
        let ty = y + PH + 3.4 * MM;
        n.forEach(l => { put(l.t, cx + PAD, ty + l.h * .72, l.w, l.s, l.c); ty += l.h; });
        if (!p.in_stock) {
          const s = 'Out of stock', sw = width(s, 7, 8);
          doc.roundedRect(cx + PAD, ty + 1, sw + 9, 12, 5).fill('#fde8e4'); put(s, cx + PAD + 4.5, ty + 9.8, 7, 8, '#aa3322');
        }
        const pb = y + h - 3.6 * MM, price = money(p.price);
        put(qty(p), cx + PAD, pb, 5, 10, '#6d6650');
        put(price, cx + CW - PAD - width(price, 8, 15), pb, 8, 15, C.price);
        doc.link(cx, y, CW, h, 'https://www.clickfor.in/products/' + encodeURIComponent(p.slug));
      });
      y += h + GAP;
    }
    if (ps.length) y += 1.5 * MM;
  });

  if (y + 14 * MM > BOTTOM) newPage();
  doc.moveTo(M, y + 1 * MM).lineTo(W - M, y + 1 * MM).lineWidth(.9).stroke(C.rule);
  const centre = (s, b, w, size, color) => put(s, (W - width(s, w, size)) / 2, b, w, size, color);
  centre('How to order: send the item names and quantity on WhatsApp to 8086 7777 90', y + 6 * MM, 6, 8.5, C.green);
  centre('Prices as on ' + today + '. See the latest at www.clickfor.in', y + 10.5 * MM, 5, 8.5, '#4b5a4d');

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) { doc.switchToPage(i); centre(`Page ${i + 1} of ${count}`, H - 5 * MM, 5, 7.5, '#9a8f72'); }
  doc.end();
  return done;
}

module.exports = { menuPdf };
