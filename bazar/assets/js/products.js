(function () {
  const B = window.Bazar, esc = B.esc;
  const $ = id => document.getElementById(id);
  let catalog, state = { q: '', sort: 'popular', cat: '', popular: false };

  const catSlugFromPath = () => { const m = /^\/category\/([^/]+)/.exec(location.pathname); return m ? decodeURIComponent(m[1]) : ''; };

  function readUrl() {
    const sp = new URLSearchParams(location.search);
    state.q = sp.get('q') || '';
    state.sort = ['popular', 'low', 'high', 'new'].includes(sp.get('sort')) ? sp.get('sort') : 'popular';
    state.popular = sp.get('filter') === 'popular';
    const slug = catSlugFromPath();
    const c = slug && catalog.categories.find(x => x.slug === slug);
    state.cat = c ? c.id : '';
  }

  function writeUrl() {
    const cat = catalog.categories.find(x => x.id === state.cat);
    const sp = new URLSearchParams();
    if (state.q) sp.set('q', state.q);
    if (state.sort !== 'popular') sp.set('sort', state.sort);
    if (state.popular) sp.set('filter', 'popular');
    const url = (cat ? '/category/' + cat.slug : '/products') + (sp.toString() ? '?' + sp : '');
    history.replaceState(null, '', url);
  }

  function filtered() {
    const q = state.q.trim().toLowerCase();
    let list = catalog.products.filter(p =>
      (!state.cat || p.category.id === state.cat) &&
      (!state.popular || p.popular) &&
      (!q || (p.name + ' ' + (p.name_ml || '') + ' ' + p.description + ' ' + p.category.name).toLowerCase().includes(q)));
    const by = {
      // Default: the order set in Admin → Products → Custom order (the catalog already comes in that order).
      popular: (a, b) => catalog.products.indexOf(a) - catalog.products.indexOf(b),
      low: (a, b) => a.price - b.price,
      high: (a, b) => b.price - a.price,
      new: (a, b) => new Date(b.created_at) - new Date(a.created_at),
    }[state.sort];
    return list.sort(by);
  }

  function render() {
    const list = filtered();
    const cat = catalog.categories.find(x => x.id === state.cat);
    $('pageTitle').textContent = cat ? cat.name : state.popular ? 'Most Loved Products' : 'All Products';
    $('pageSub').textContent = cat && cat.description ? cat.description : 'Pick what you love, then tap Buy on WhatsApp.';
    $('crumbNow').textContent = cat ? cat.name : 'Products';
    document.title = (cat ? cat.name + ' | ' : 'Products | ') + 'Bazar by clickfor.in';
    $('count').textContent = list.length + (list.length === 1 ? ' product' : ' products');
    const dirty = state.q || state.cat || state.popular || state.sort !== 'popular';
    $('clearAll').hidden = !dirty;
    $('qClear').hidden = !state.q;
    $('sort').value = state.sort;
    $('filter').value = state.popular ? 'popular' : state.cat ? 'cat:' + state.cat : 'all';
    $('menuGet').hidden = !!(state.cat || state.popular);   // the menu has every product, so it sits on All Products
    $('catStrip').querySelectorAll('.cat-tile').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat === state.cat && !(state.popular && !state.cat))));
    if (!catalog.products.length) {
      $('grid').innerHTML = B.emptyProducts({ title: 'The shelves are being stocked', text: 'New products are being added. Message us on WhatsApp to ask what is available.' }, false);
    } else if (!list.length) {
      $('grid').innerHTML = B.emptyProducts({ title: state.q ? `No products match “${state.q}”` : 'No products found', text: 'Try a different word, or clear the filters to see everything. You can also ask us on WhatsApp.' }, true);
    } else {
      $('grid').innerHTML = list.map(B.productCard).join('');
    }
  }

  function update() { writeUrl(); render(); }

  // Product menu (PDF): download it, or share its link. /menu.pdf is always made from the current products.
  (function menu() {
    const url = location.origin + '/menu.pdf', text = 'Bazar product menu with prices';
    const btn = $('menuShare'), pop = $('menuPop'), copy = $('menuCopy');
    const show = on => { pop.hidden = !on; btn.setAttribute('aria-expanded', String(on)); };
    $('menuWa').href = 'https://wa.me/?text=' + encodeURIComponent(text + ': ' + url);
    btn.addEventListener('click', async () => {
      // Phones open their own share sheet (WhatsApp, Messages…). Computers get the small box.
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ title: 'Bazar product menu', text, url }); return; }
        catch (e) { if (e.name === 'AbortError') return; }
      }
      show(pop.hidden);
    });
    copy.addEventListener('click', async () => {
      let ok = true;
      try { await navigator.clipboard.writeText(url); }
      catch { const i = document.createElement('input'); i.value = url; document.body.appendChild(i); i.select(); ok = document.execCommand('copy'); i.remove(); }
      if (!ok) { prompt('Copy this link:', url); return; }
      copy.textContent = 'Link copied'; $('menuMsg').textContent = 'Link copied';
      setTimeout(() => { copy.textContent = 'Copy link'; $('menuMsg').textContent = ''; }, 2000);
    });
    // Download on phones. iPhone and iPad: the system sheet, which has "Save to Files" (a plain download there
    // depends on the browser, and some only offer Google Drive). Android: the system "save where?" screen.
    // Computers, and phones without these, keep the plain download link.
    const dl = $('menuDl'), dlText = dl.querySelector('span'), NAME = 'Bazar-Menu.pdf';
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    const android = /Android/.test(navigator.userAgent);
    const canSheet = () => { try { return !!navigator.canShare && navigator.canShare({ files: [new File(['x'], NAME, { type: 'application/pdf' })] }); } catch { return false; } };
    const how = ios && canSheet() ? 'sheet' : android && window.showSaveFilePicker ? 'picker' : '';
    let file = null, busy = false;
    const label = t => { dlText.textContent = t; $('menuMsg').textContent = t === 'Download menu' ? '' : t; };
    const plain = () => { file = null; label('Download menu'); location.href = dl.href; };
    if (how) dl.addEventListener('click', async e => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      try {
        if (!file) {
          label('Preparing…');
          const r = await fetch('/menu.pdf');
          if (!r.ok) throw new Error('menu ' + r.status);
          file = new File([await r.blob()], NAME, { type: 'application/pdf' });
        }
        if (how === 'sheet') await navigator.share({ files: [file] });   // the file alone: extra text hides "Save to Files"
        else {
          const h = await window.showSaveFilePicker({ suggestedName: NAME, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] });
          const w = await h.createWritable(); await w.write(file); await w.close();
        }
        file = null;
        if (how === 'picker') { label('Saved'); setTimeout(() => label('Download menu'), 2000); } else label('Download menu');
      } catch (err) {
        if (err.name === 'AbortError') { file = null; label('Download menu'); }               // closed without saving
        else if (file && /NotAllowedError|SecurityError/.test(err.name) && dlText.textContent === 'Preparing…') label('Save to Files');   // slow connection: the phone wants a fresh tap
        else plain();
      } finally { busy = false; }
    });
    document.addEventListener('click', e => { if (!pop.hidden && !$('menuGet').contains(e.target)) show(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) { show(false); btn.focus(); } });
  })();

  B.boot({ active: 'products' }).then(c => {
    catalog = c; readUrl();
    $('filter').insertAdjacentHTML('beforeend', c.categories.map(x => `<option value="cat:${esc(x.id)}">${esc(x.name)}</option>`).join(''));
    $('q').value = state.q;
    // Category strip (same boxes as the homepage). "All" is selected by default.
    const cats = c.categories.filter(x => x.count);
    $('catStrip').innerHTML = [{ id: '', name: 'All' }, ...cats].map(x => `<button class="cat-tile" type="button" data-cat="${esc(x.id)}" aria-pressed="false"><h3>${esc(x.name)}</h3></button>`).join('');
    $('catStrip').addEventListener('click', e => {
      const b = e.target.closest('.cat-tile'); if (!b) return;
      state.cat = b.dataset.cat; state.popular = false; update();
      b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    });
    $('filter').addEventListener('change', e => {
      const v = e.target.value;
      state.popular = v === 'popular';
      state.cat = v.startsWith('cat:') ? v.slice(4) : '';
      update();
    });
    let t;
    $('q').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value; update(); }, 150); });
    $('qClear').addEventListener('click', () => { $('q').value = ''; state.q = ''; update(); $('q').focus(); });
    $('sort').addEventListener('change', e => { state.sort = e.target.value; update(); });
    const clearAll = () => { state = { q: '', sort: 'popular', cat: '', popular: false }; $('q').value = ''; update(); };
    $('clearAll').addEventListener('click', clearAll);
    $('grid').addEventListener('click', e => { if (e.target.closest('[data-clear]')) clearAll(); });
    render();
  }).catch(() => {
    $('count').textContent = '';
    $('grid').innerHTML = B.emptyProducts({ title: 'We could not load products', text: 'Please refresh the page, or message us on WhatsApp and we will help you.' }, false);
  });
})();
