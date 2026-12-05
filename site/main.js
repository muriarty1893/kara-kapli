// Hesap Defteri download site. The download plates always point at the newest APK under a name
// that never changes (releases/latest/download/HesapDefteri.apk), so they work without this file
// and whatever GitHub's API says. The API only fills in the size and version on the plates.
(() => {
  'use strict';

  /* ── Download plates: size and version of the newest release ── */
  const RELEASES = 'https://api.github.com/repos/muriarty1893/kara-kapli/releases/latest';
  const plates = document.querySelectorAll('[data-download]');
  fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((rel) => {
      const apk = (rel.assets || []).find((a) => /\.apk$/i.test(a.name));
      if (!apk) return;
      const mb = Math.round(apk.size / 1048576);
      const version = (rel.name || '').replace(/^Sürüm\s*/i, '');
      plates.forEach((a) => {
        const meta = a.querySelector('[data-meta]');
        if (meta) meta.textContent = `Android · ${mb} MB · Sürüm ${version}`;
        a.setAttribute('aria-label', `Hesap Defteri'ni indir, Android, ${mb} MB, sürüm ${version}`);
      });
    })
    .catch(() => {
      /* The plates keep their plain label and still download. */
    });

  /* ── Screenshots: the two buttons move the row by one screen ── */
  const shots = document.querySelector('[data-shots]');
  const prev = document.querySelector('[data-shots-prev]');
  const next = document.querySelector('[data-shots-next]');
  if (shots && prev && next) {
    const step = () => {
      const item = shots.querySelector('li');
      const gap = parseFloat(getComputedStyle(shots).columnGap) || 0;
      return item ? item.getBoundingClientRect().width + gap : shots.clientWidth;
    };
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const go = (dir) => shots.scrollBy({ left: dir * step(), behavior: reduce.matches ? 'auto' : 'smooth' });
    const edges = () => {
      prev.disabled = shots.scrollLeft <= 2;
      next.disabled = shots.scrollLeft + shots.clientWidth >= shots.scrollWidth - 2;
    };
    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    shots.addEventListener('scroll', edges, { passive: true });
    window.addEventListener('resize', edges);
    edges();
  }

  /* ── Phones: a download button docked at the bottom once the hero's has scrolled away,
        and out of the way again where the closing button is on screen ── */
  const dock = document.querySelector('[data-dock]');
  const heroCta = document.querySelector('[data-hero-cta]');
  const finalBox = document.querySelector('[data-final]');
  if (dock && heroCta && finalBox && 'IntersectionObserver' in window) {
    let heroSeen = true;
    let finalSeen = false;
    const dockLink = dock.querySelector('a');
    const update = () => {
      const show = !heroSeen && !finalSeen;
      dock.toggleAttribute('data-shown', show);
      dock.setAttribute('aria-hidden', String(!show));
      if (dockLink) dockLink.tabIndex = show ? 0 : -1;
    };
    new IntersectionObserver(([e]) => { heroSeen = e.isIntersecting; update(); }).observe(heroCta);
    new IntersectionObserver(([e]) => { finalSeen = e.isIntersecting; update(); }).observe(finalBox);
  }

  /* ── Try the handwritten receipt: the app's own form, written on with a finger ── */
  const paper = document.querySelector('[data-paper]');
  if (!paper) return;
  const formHost = paper.querySelector('[data-form]');
  const layer = paper.querySelector('[data-ink-layer]');
  const toggle = document.querySelector('[data-pen-toggle]');
  const undoBtn = document.querySelector('[data-undo]');
  const clearBtn = document.querySelector('[data-clear]');
  const dots = [...document.querySelectorAll('[data-ink]')];
  const NS = 'http://www.w3.org/2000/svg';
  const WIDTH = 2.2;
  let ink = dots[0]?.dataset.ink || '#1b2f8f';
  const strokes = []; // each: the <path> element

  const today = new Date();
  const date = [today.getDate(), today.getMonth() + 1].map((n) => String(n).padStart(2, '0')).join('.') + '.' + today.getFullYear();
  fetch('/img/fis-form.svg')
    .then((r) => r.text())
    .then((svg) => { formHost.innerHTML = svg.replace('__TARIH__', date); })
    .catch(() => {});

  dots.forEach((d) => {
    d.style.setProperty('--c', d.dataset.ink);
    d.addEventListener('click', () => {
      ink = d.dataset.ink;
      dots.forEach((x) => x.setAttribute('aria-checked', String(x === d)));
      setWriting(true);
    });
  });

  const setWriting = (on) => {
    paper.toggleAttribute('data-writing', on);
    toggle.setAttribute('aria-pressed', String(on));
    toggle.textContent = on ? 'Kalemi bırak' : 'Kalemi al';
  };
  toggle.addEventListener('click', () => setWriting(!paper.hasAttribute('data-writing')));

  const sync = () => {
    undoBtn.disabled = strokes.length === 0;
    clearBtn.disabled = strokes.length === 0;
    paper.toggleAttribute('data-used', strokes.length > 0);
  };
  undoBtn.addEventListener('click', () => { strokes.pop()?.remove(); sync(); });
  clearBtn.addEventListener('click', () => { strokes.splice(0).forEach((p) => p.remove()); sync(); });

  // Same smoothing as the app (lib/handwritten.ts strokePath): curves through the midpoints.
  const r1 = (v) => Math.round(v * 10) / 10;
  const pathOf = (p) => {
    if (p.length < 4) return `M${r1(p[0])} ${r1(p[1])}l0.01 0`;
    if (p.length < 6) return `M${r1(p[0])} ${r1(p[1])}L${r1(p[2])} ${r1(p[3])}`;
    let d = `M${r1(p[0])} ${r1(p[1])}`;
    for (let i = 2; i < p.length - 2; i += 2) d += `Q${r1(p[i])} ${r1(p[i + 1])} ${r1((p[i] + p[i + 2]) / 2)} ${r1((p[i + 1] + p[i + 3]) / 2)}`;
    return `${d}L${r1(p[p.length - 2])} ${r1(p[p.length - 1])}`;
  };

  let pts = null;
  let path = null;
  let pointer = null;
  const toPaper = (e) => {
    const m = layer.getScreenCTM();
    if (!m) return [0, 0];
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [pt.x, pt.y];
  };

  layer.addEventListener('pointerdown', (e) => {
    if (!paper.hasAttribute('data-writing') || pointer !== null) return;
    pointer = e.pointerId;
    layer.setPointerCapture(e.pointerId);
    pts = toPaper(e);
    path = document.createElementNS(NS, 'path');
    for (const [k, v] of Object.entries({ fill: 'none', stroke: ink, 'stroke-width': WIDTH, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) path.setAttribute(k, v);
    path.setAttribute('d', pathOf(pts));
    layer.appendChild(path);
    e.preventDefault();
  });
  layer.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer || !pts) return;
    const [x, y] = toPaper(e);
    const lx = pts[pts.length - 2];
    const ly = pts[pts.length - 1];
    if (Math.abs(x - lx) < 0.8 && Math.abs(y - ly) < 0.8) return;
    pts.push(x, y);
    path.setAttribute('d', pathOf(pts));
  });
  const end = (e) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    if (path) strokes.push(path);
    pts = null;
    path = null;
    sync();
  };
  layer.addEventListener('pointerup', end);
  layer.addEventListener('pointercancel', end);
})();
