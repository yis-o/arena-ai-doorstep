/* Doorstep — page geometry.
 *
 * Arena's layout is not something we can hard-code: sidebar width, header height
 * and chat offsets differ by window size, and can change when they redesign.
 * So we measure, and re-measure when anything moves.
 *
 * Everything here is a heuristic. The panel's debug overlay shows what was
 * detected, so a human can confirm or correct it without reading console logs.
 */
(function (global) {
  'use strict';

  function box(el) {
    var r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
  }

  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  }

  function describe(el) {
    if (!el) return 'none';
    var cls = (el.className && String(el.className).trim().split(/\s+/).slice(0, 2).join('.')) || '';
    return el.tagName.toLowerCase() + (cls ? '.' + cls : '') + (el.id ? '#' + el.id : '');
  }

  /* Arena's left sidebar: a tall, narrow element hugging the left edge.
   * Collapsed it is a rail; expanded it is a few hundred px wide. */
  function findSidebar() {
    var best = null;
    var nodes = document.querySelectorAll('body *');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var r = el.getBoundingClientRect();
      if (r.x > 8) continue;                       // must hug the left edge
      if (r.width < 24 || r.width > 460) continue;  // rail .. reasonable sidebar
      if (r.height < window.innerHeight * 0.55) continue;
      if (!visible(el)) continue;
      // Prefer the widest of the candidates (the outer container).
      if (!best || r.width > best.w) {
        best = { el: el, w: Math.round(r.width), h: Math.round(r.height) };
      }
    }
    return best;
  }

  /* Arena's top bar: short, full-width, at the very top. */
  function findHeader() {
    var best = null;
    var nodes = document.querySelectorAll('body *');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var r = el.getBoundingClientRect();
      if (r.y > 4) continue;
      if (r.height < 30 || r.height > 80) continue;
      if (r.width < window.innerWidth * 0.5) continue;
      if (!visible(el)) continue;
      if (!best || r.height < best.h) {
        best = { el: el, h: Math.round(r.height) };
      }
    }
    return best;
  }

  /* The composer: biggest low-on-the-page editable element. */
  function findComposer() {
    var nodes = document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]');
    var best = null, score = -1;
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var r = el.getBoundingClientRect();
      if (r.width < 160 || r.height < 20) continue;
      if (!visible(el)) continue;
      var s = r.width + r.top;
      if (s > score) { score = s; best = el; }
    }
    return best;
  }

  function measure() {
    var sidebar = findSidebar();
    var header = findHeader();
    var composer = findComposer();

    var sidebarW = sidebar ? sidebar.w : 0;
    // A collapsed rail is thin; an expanded sidebar is wide enough to want its
    // space back. The panel yields entirely in that case (decisions.md #6).
    var expanded = sidebarW > 120;

    return {
      headerH: header ? header.h : 44,
      sidebarW: sidebarW,
      sidebarExpanded: expanded,
      sidebarDesc: sidebar ? describe(sidebar.el) : 'none',
      headerDesc: header ? describe(header.el) : 'none',
      composerDesc: composer ? describe(composer) : 'none',
      composerBox: composer ? box(composer) : null,
      viewport: [window.innerWidth, window.innerHeight]
    };
  }

  global.DoorstepMeasure = { measure: measure, describe: describe };
})(window);
