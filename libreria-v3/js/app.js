// Librería v3 — arranque: rutas, búsqueda ⌘K, tema, cabecera.
import { route, Router, Theme, legacyRedirect, loadCore, loadEvents, $, isMobile } from './core.js';
import { openPalette, paletteOpen } from './search.js';

const V = (file, key = 'default') => () => import(`./views/${file}.js`).then(m => m[key]);
route(/^\/$/, V('entrada'));
route(/^\/libros(?:\/(portadas|lomos))?(?:\/(tema|autor|epoca|publicacion))?$/, V('libros', 'librero'));
route(/^\/estante\/([^/]+)$/, V('libros', 'estante'));
route(/^\/libro\/([^/]+)(?:\/(presentacion))?$/, V('libro'));
route(/^\/tiempo(?:\/(ev)\/([a-z0-9]+)|\/(-?\d+))?$/, V('tiempo'));
route(/^\/era\/(\d+)$/, V('paginas', 'era'));
route(/^\/lugar\/([^/]+)$/, V('paginas', 'lugar'));
route(/^\/autores$/, V('paginas', 'autores'));
route(/^\/autor\/([^/]+)$/, V('paginas', 'autor'));
route(/^\/buscar\/(.+)$/, V('paginas', 'buscar'));
route(/^\/hoy(?:\/(\d\d-\d\d))?$/, V('paginas', 'hoy'));
route(/^\/mas$/, V('paginas', 'mas'));
route(/^\/atlas(?:\/([a-z0-9_]+))?$/, V('atlas'));
route(/^\/recorridos$/, V('recorridos', 'lista'));
route(/^\/recorrido\/([^/]+)$/, V('recorridos', 'detalle'));

$('#themeBtn').addEventListener('click', () => Theme.toggle());
$('#searchBtn').addEventListener('click', () => openPalette());
$('#fabSearch').addEventListener('click', () => openPalette());
addEventListener('keydown', e => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  else if (e.key === '/' && !typing && !paletteOpen()) { e.preventDefault(); openPalette(); }
});
// cabecera que se esconde al bajar en móvil
let lastY = 0;
addEventListener('scroll', () => { const y = scrollY; if (isMobile()) document.body.classList.toggle('hide-top', y > lastY && y > 80); lastY = y; }, { passive: true });
addEventListener('hashchange', () => { document.body.classList.remove('hide-top'); Router.run(); });
(async () => {
  await legacyRedirect();
  await loadCore().catch(() => {});
  Router.run();
  // precarga ociosa del índice de eventos (búsqueda y tiempo)
  const c = navigator.connection || {};
  if (!c.saveData && !/2g/.test(c.effectiveType || '') && innerWidth > 640) (window.requestIdleCallback || setTimeout)(() => loadEvents().catch(() => {}), { timeout: 6000 });
})();
