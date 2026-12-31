// /menu.pdf: the product menu as a PDF, always made from the current products.
const db = require('./_lib/db');
const { catalog } = require('./public');

module.exports = async function handler(req, res) {
  const plain = (status, text) => { res.statusCode = status; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(text); };
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return plain(405, 'Method not allowed');
    if (!db.configured()) return plain(503, 'The menu is not ready yet.');
    const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
    const { menuPdf } = require('./_lib/menu-pdf');   // loaded here so a load problem still gives the friendly message below
    const pdf = await menuPdf(await catalog());
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', pdf.length);
    res.setHeader('Content-Disposition', (q.download ? 'attachment' : 'inline') + '; filename="Bazar-Menu.pdf"');
    // Kept for a minute so many people can open the link at once; price changes show soon after.
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
    res.end(req.method === 'HEAD' ? undefined : pdf);
  } catch (e) {
    console.error('menu pdf error', e);
    if (e && e.code) res.setHeader('X-Menu-Error', String(e.code).replace(/[^A-Z0-9_]/gi, ''));
    plain(500, 'We could not make the menu just now. Please try again, or message us on WhatsApp: 8086 7777 90.');
  }
};
