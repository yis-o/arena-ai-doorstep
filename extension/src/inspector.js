/* Doorstep — page inspector.
 *
 * We cannot see the live Arena page while designing, so the extension reports
 * back. This is throwaway scaffolding for step 2, but it is the fastest way to
 * learn the real DOM without guessing.
 *
 * What it does:
 *   - finds the composer (the input you type into)
 *   - finds the last assistant message
 *   - reports the sidebar width, so the panel can match it
 *   - answers "am I still attached?" after the page re-renders
 */
(function (global) {
  'use strict';

  function describe(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect();
    var attrs = {};
    var i, a;
    for (i = 0; i < el.attributes.length; i++) {
      a = el.attributes[i];
      if (a.name === 'class' || a.name === 'id' || a.name.indexOf('data-') === 0) {
        attrs[a.name] = a.value.slice(0, 120);
      }
    }
    return {
      tag: el.tagName.toLowerCase(),
      attrs: attrs,
      box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      text: (el.innerText || '').slice(0, 80)
    };
  }

  function composer() {
    // Prefer a visible, editable, roughly chat-box-shaped element.
    var candidates = document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]');
    var best = null, bestScore = -1;
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      var r = el.getBoundingClientRect();
      if (r.width < 120 || r.height < 16) continue;
      if (r.top < 0) continue;
      var score = r.width + r.top; // big and low on the page
      if (score > bestScore) { bestScore = score; best = el; }
    }
    return best;
  }

  function messages() {
    var els = document.querySelectorAll('[data-message-author-role], [data-role], article, .prose');
    return Array.prototype.slice.call(els, -3);
  }

  function sidebarWidth() {
    // Best effort: the leftmost tall, narrow column.
    var nodes = document.body.children;
    var left = 0;
    for (var i = 0; i < nodes.length; i++) {
      var r = nodes[i].getBoundingClientRect();
      if (r.x < 4 && r.height > window.innerHeight * 0.6 && r.width > 40 && r.width < 400) {
        left = Math.max(left, Math.round(r.width));
      }
    }
    return left;
  }

  function report() {
    return {
      url: location.href,
      viewport: [window.innerWidth, window.innerHeight],
      composer: describe(composer()),
      recentMessages: messages().map(describe),
      sidebarWidth: sidebarWidth(),
      attached: !!document.getElementById('doorstep-host'),
      hostPresent: !!document.getElementById('doorstep-host'),
      time: new Date().toISOString()
    };
  }

  global.DoorstepInspector = { report: report };
})(window);
