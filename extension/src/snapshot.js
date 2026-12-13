/* Page snapshot.
 *
 * Every bug in this project has come from building against fragments of HTML —
 * three lines of a subtree, a class name without its ancestors, a guess about
 * whether a button was clickable. Pasting fragments back and forth has cost
 * more time than the whole adapter.
 *
 * So: this copies the actual anatomy of the page as text. Attributes, sizes,
 * what is under the pointer, which ancestor holds which control, what the
 * composer's surroundings look like. One click, and it is real.
 */
(function (global) {
  'use strict';

  var S = {};

  function attrs(el, skipClass) {
    var o = {};
    for (var i = 0; i < el.attributes.length; i++) {
      var a = el.attributes[i];
      if (skipClass && a.name === 'class') continue;
      if (a.name === 'style') continue;
      if (a.name === 'd') continue;                     // svg path data
      o[a.name] = String(a.value).slice(0, 90);
    }
    return o;
  }

  function box(el) {
    try {
      var r = el.getBoundingClientRect();
      return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
    } catch (e) { return null; }
  }

  function vis(el) {
    try {
      var r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      var c = getComputedStyle(el);
      return c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05;
    } catch (e) { return false; }
  }

  function line(el, depth) {
    var pad = new Array(depth + 1).join('  ');
    var t = (el.innerText || '').trim().replace(/\s+/g, ' ');
    var s = pad + el.tagName.toLowerCase();
    var a = attrs(el);
    var keys = Object.keys(a);
    if (keys.length) {
      s += ' ' + keys.map(function (k) {
        return k + '=' + JSON.stringify(a[k]).slice(0, 70);
      }).join(' ');
    }
    if (el.className && typeof el.className === 'string' && el.className.trim())
      s += ' .' + el.className.trim().split(/\s+/).slice(0, 6).join('.');
    var b = box(el);
    if (b) s += ' [' + b.join(',') + ']';
    if (!vis(el)) s += ' (not visible)';
    if (t) s += '  "' + t.slice(0, 70) + '"';
    return s;
  }

  /* A subtree as indented text, depth-limited and size-capped. */
  function tree(el, depth, maxDepth, budget) {
    var out = [];
    (function walk(node, d) {
      if (d > maxDepth || out.length > budget.max) return;
      if (node.nodeType !== 1) return;
      var tag = node.tagName;
      if (/^(svg|path|kbd|script|style|noscript)$/i.test(tag)) {
        out.push(new Array(d + 1).join('  ') + tag.toLowerCase() + ' (elided)');
        return;
      }
      out.push(line(node, d));
      budget.lines++;
      for (var i = 0; i < node.children.length; i++) walk(node.children[i], d + 1);
    })(el, depth);
    if (out.length > budget.max) out.push('… truncated');
    return out.join('\n');
  }

  function buttonInfo(b) {
    var label = [b.getAttribute('aria-label'), b.title, (b.innerText || '').trim().replace(/\s+/g, ' ')]
      .filter(function (x) { return x && x.trim(); }).join(' | ');
    var c = {};
    try {
      var cs = getComputedStyle(b);
      c = { pe: cs.pointerEvents, cur: cs.cursor, op: cs.opacity, disp: cs.display };
    } catch (e) {}
    return {
      label: label.slice(0, 80),
      type: b.getAttribute('type'),
      disabled: !!b.disabled,
      ariaDisabled: b.getAttribute('aria-disabled'),
      state: b.getAttribute('data-state'),
      slot: b.getAttribute('data-slot'),
      box: box(b),
      visible: vis(b),
      style: c
    };
  }

  function whatIsOnTop(el) {
    try {
      var r = el.getBoundingClientRect();
      var x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (r.width <= 0 || r.height <= 0) return { reason: 'zero size' };
      var top = document.elementFromPoint(x, y);
      return {
        at: [Math.round(x), Math.round(y)],
        top: top ? { tag: top.tagName.toLowerCase(), cls: String(top.className || '').slice(0, 90) } : null,
        isSelf: top === el,
        isInside: !!(top && (el.contains(top) || (top.contains && top.contains(el))))
      };
    } catch (e) { return { error: String(e.message || e) }; }
  }

  /* ---------- the composer, with everything around it ---------- */
  function composer() {
    var el = null;
    var cands = document.querySelectorAll('div.tiptap, [contenteditable="true"], .ProseMirror, textarea');
    for (var i = 0; i < cands.length; i++) {
      if (vis(cands[i])) { el = cands[i]; break; }
    }
    if (!el) {
      return {
        found: false,
        editables: Array.prototype.map.call(cands, function (c) {
          return { desc: c.tagName.toLowerCase() + ' ' + String(c.className || '').slice(0, 60), box: box(c), visible: vis(c) };
        })
      };
    }

    var path = [];
    var n = el, d = 0;
    while (n && n !== document.body && d < 8) {
      path.push(line(n, d));
      n = n.parentElement; d++;
    }

    /* The buttons a send could plausibly use: anything in the composer's
     * nearest few ancestors, plus their bounding boxes so the arrow at the
     * right edge can be identified by position rather than by guesswork. */
    var scope = el;
    for (var up = 0; up < 6 && scope && scope.querySelectorAll('button').length === 0; up++)
      scope = scope.parentElement;
    var btns = scope ? scope.querySelectorAll('button') : [];

    return {
      found: true,
      desc: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).trim().split(/\s+/).join('.') : ''),
      box: box(el),
      role: el.getAttribute('role'),
      ariaDisabled: el.getAttribute('aria-disabled'),
      placeholder: el.getAttribute('data-placeholder') || el.getAttribute('aria-placeholder'),
      empty: !(el.innerText || '').trim(),
      activeElement: document.activeElement === el,
      pathUp: path,
      buttonScope: scope ? line(scope, 0) : null,
      buttons: Array.prototype.map.call(btns, buttonInfo),
      form: (function () { var f = el.closest('form'); return f ? line(f, 0) : null; })(),
      subtree: tree(el.parentElement && el.parentElement.parentElement ? el.parentElement.parentElement : el, 0, 5, { lines: 0, max: 120 })
    };
  }

  /* ---------- the review panel ---------- */
  function review() {
    var card = document.querySelector('[data-perf-target="review"]');
    if (!card) {
      var any = document.querySelectorAll('[data-perf-target]');
      return {
        present: false,
        perfTargets: Array.prototype.map.call(any, function (a) {
          return { value: a.getAttribute('data-perf-target'), visible: vis(a), box: box(a) };
        })
      };
    }
    var btns = card.querySelectorAll('button');
    var infos = Array.prototype.map.call(btns, buttonInfo);
    var close = null;
    for (var i = 0; i < btns.length; i++) {
      if (/close|dismiss|закрыть/i.test((btns[i].getAttribute('aria-label') || ''))) { close = btns[i]; break; }
    }
    return {
      present: true,
      visible: vis(card),
      box: box(card),
      buttons: infos,
      closeFound: !!close,
      closeOnTop: close ? whatIsOnTop(close) : null,
      html: tree(card, 0, 4, { lines: 0, max: 90 })
    };
  }

  /* ---------- the transcript ---------- */
  function transcript() {
    var turns = document.querySelectorAll('[data-agent-transcript-message]');
    var out = [];
    var start = Math.max(0, turns.length - 5);
    for (var i = start; i < turns.length; i++) {
      var t = turns[i];
      var isUser = !!t.querySelector('[data-user-message-layout]');
      out.push({
        index: i, of: turns.length,
        id: (t.getAttribute('data-chat-message-id') || '').slice(0, 8),
        user: isUser,
        box: box(t),
        chars: (t.innerText || '').trim().length,
        starts: (t.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 70),
        tree: tree(t, 0, 4, { lines: 0, max: 70 })
      });
    }
    var log = document.querySelector('[role="log"]');
    return {
      count: turns.length,
      logBox: log ? box(log) : null,
      logScroll: log ? { top: Math.round(log.scrollTop), height: Math.round(log.scrollHeight) } : null,
      turns: out
    };
  }

  /* ---------- every published data-attribute on the page ---------- */
  function published() {
    var seen = {}, out = [];
    var all = document.querySelectorAll('*');
    for (var i = 0; i < all.length && i < 6000; i++) {
      var el = all[i];
      if (el.closest && el.closest('#doorstep-root')) continue;
      for (var j = 0; j < el.attributes.length; j++) {
        var a = el.attributes[j];
        if (!/^(data-|role$|aria-label$|aria-live$|aria-expanded$)/.test(a.name)) continue;
        if (a.name === 'data-perf-target' && a.value === 'transcript') continue;
        var key = a.name + '=' + a.value;
        if (seen[key]) { seen[key].count++; continue; }
        seen[key] = {
          name: a.name, value: String(a.value).slice(0, 40),
          tag: el.tagName.toLowerCase(),
          cls: String(el.className || '').slice(0, 70),
          visible: vis(el),
          count: 1
        };
        if (out.length < 70) out.push(seen[key]);
      }
    }
    return out;
  }

  /* ---------- every button, so labels are not guessed ---------- */
  function buttons() {
    var all = document.querySelectorAll('button, [role="button"], [type="submit"]');
    var out = [];
    for (var i = 0; i < all.length; i++) {
      if (all[i].closest && all[i].closest('#doorstep-root')) continue;
      var info = buttonInfo(all[i]);
      if (!info.visible) continue;
      info.text = (all[i].innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      out.push(info);
      if (out.length >= 45) break;
    }
    return out;
  }

  /* Each section is captured independently. v0.8.0 threw inside one section
   * and lost the entire snapshot — the one moment it was most needed. A failed
   * section now reports its own error and the rest still gets copied. */
  function section(parts, title, fn) {
    parts.push('\n=== ' + title + ' ===');
    try {
      parts.push(fn());
    } catch (e) {
      parts.push('SECTION FAILED: ' + (e && e.message ? e.message : String(e)));
      parts.push((e && e.stack ? String(e.stack).split('\n').slice(0, 4).join('\n') : ''));
    }
  }

  S.snapshot = function () {
    var parts = [];
    var t = new Date();
    parts.push('DOORSTEP PAGE SNAPSHOT');
    parts.push('taken: ' + t.toTimeString().slice(0, 8));
    parts.push('version: ' + (function () {
      try { return chrome.runtime.getManifest().version; } catch (e) { return '?'; }
    })());
    parts.push('url: ' + location.href);
    parts.push('viewport: ' + window.innerWidth + 'x' + window.innerHeight + ' dpr ' + (window.devicePixelRatio || 1));
    parts.push('focused: ' + (function () {
      var a = document.activeElement;
      return a ? a.tagName.toLowerCase() + (a.className ? '.' + String(a.className).split(/\s+/)[0] : '') : 'none';
    })());

    section(parts, 'COMPOSER', function () {
      var c = composer();
      if (!c.found) {
        return 'NOT FOUND\n' + JSON.stringify(c.editables, null, 1);
      }
      var out = [];
      out.push('desc: ' + c.desc);
      out.push('box: ' + JSON.stringify(c.box) + '  role=' + c.role + '  aria-disabled=' + c.ariaDisabled);
      out.push('empty: ' + c.empty + '  focused: ' + c.activeElement);
      out.push('\n-- ancestors --');
      out.push(c.pathUp.join('\n'));
      out.push('\n-- button scope --');
      out.push(c.buttonScope || '(none)');
      out.push('\n-- buttons in scope --');
      out.push(JSON.stringify(c.buttons, null, 1));
      if (c.form) { out.push('\n-- form --'); out.push(c.form); }
      out.push('\n-- composer subtree --');
      out.push(c.subtree);
      return out.join('\n');
    });

    section(parts, 'REVIEW PANEL', function () {
      var r = review();
      if (!r.present) {
        return 'not present. data-perf-targets on the page:\n' + JSON.stringify(r.perfTargets, null, 1);
      }
      return [
        'visible: ' + r.visible + '  box: ' + JSON.stringify(r.box),
        'closeFound: ' + r.closeFound,
        'closeOnTop: ' + JSON.stringify(r.closeOnTop),
        '\n-- buttons --',
        JSON.stringify(r.buttons, null, 1),
        '\n-- html --',
        r.html
      ].join('\n');
    });

    section(parts, 'TRANSCRIPT (last 5 turns)', function () {
      var tr = transcript();
      var out = ['turns: ' + tr.count + '  logBox: ' + JSON.stringify(tr.logBox) +
                 '  scroll: ' + JSON.stringify(tr.logScroll)];
      tr.turns.forEach(function (turn) {
        out.push('\n--- turn ' + turn.index + '/' + (turn.of - 1) + '  id ' + turn.id +
                 '  ' + (turn.user ? 'USER' : 'assistant') +
                 '  box ' + JSON.stringify(turn.box) + '  chars ' + turn.chars + ' ---');
        out.push(turn.tree);
      });
      return out.join('\n');
    });

    section(parts, 'PUBLISHED ATTRIBUTES', function () {
      return JSON.stringify(published(), null, 1);
    });

    section(parts, 'ALL VISIBLE BUTTONS', function () {
      return JSON.stringify(buttons(), null, 1);
    });

    return parts.join('\n');
  };

  global.DoorstepSnapshot = S;
})(window);
