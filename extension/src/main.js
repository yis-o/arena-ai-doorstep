/* Doorstep — entry point (step 2, take 2).
 *
 * Fixes from the first run on the real page:
 *   - no more `left: 0`. The panel is placed AFTER Arena's sidebar and BELOW its
 *     header, from live measurements.
 *   - if Arena's sidebar is expanded, the panel yields entirely (decisions #6).
 *   - a debug overlay draws the boxes we detected, so positioning can be checked
 *     by eye instead of by reading console logs.
 *
 * Still no daemon. The tree is demo data.
 */
(function () {
  'use strict';

  if (window.__doorstepLoaded) return;
  window.__doorstepLoaded = true;

  var KEY_NUDGE = 'dz.nudge';

  function log() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('%c[doorstep]', 'color:#4bcf8f;font-weight:700');
    console.log.apply(console, a);
  }

  function boot() {
    if (!document.body) return;

    var mounted = window.DoorstepShadow.mount();
    var root = mounted.root;
    var host = mounted.host;

    var frame = root.getElementById('dzFrame');
    var themeKey = null;

    // Sample the page once and on demand, and repaint when it changes.
    function refreshTheme() {
      var p = window.DoorstepTheme.palette();
      var key = [p.bg, p.text, p.scheme].join('|');
      if (key === themeKey) return p;
      themeKey = key;
      // The live container is the shadow root's first element (holds style + nodes).
      var live = root.querySelector('style').parentNode;
      window.DoorstepPanel.applyPalette(live, p);
      return p;
    }
    var card = root.getElementById('dzCard');
    var pill = root.getElementById('dzPill');
    var pillText = root.getElementById('dzPillText');
    var undo = root.getElementById('dzUndo');
    var visited = root.getElementById('dzVisited');
    var dbg = root.getElementById('dzDbg');
    var bubble = root.getElementById('dzBubble');
    var bubbleCmd = root.getElementById('dzBubbleCmd');
    var bubbleNote = root.getElementById('dzBubbleNote');

    /* Mirror the pending request into the bubble, replacing the pill entirely
       when something is waiting. Shows what would happen and for where. */
    function syncBubble(show) {
      if (!bubble) return;
      var waiting = card && !card.hidden;
      bubble.classList.toggle('on', !!show && waiting);
      if (show && waiting) {
        var cmd = card.querySelector('.cmd');
        var note = card.querySelector('.note');
        bubbleCmd.textContent = cmd ? cmd.textContent : '';
        bubbleNote.textContent = note ? note.textContent : '';
        // Keep the bubble clear of Arena's own chrome, same rule as the pill.
        var m = window.DoorstepMeasure.measure();
        bubble.style.left = (m.sidebarW > 0 ? m.sidebarW + 12 : 12) + 'px';
      }
    }

    /* Visibility has three modes:
     *   'auto'  — follow the layout: show unless Arena's sidebar is expanded
     *   'shown' — the user opened it; stay up even over an expanded sidebar
     *   'off'   — the user closed it; stay down even in the empty strip
     * 'off' is what "close" means now. Without it, closing in the collapsed-sidebar
     * mode is a no-op: the layout rule simply shows the panel again. */
    var lastSidebarState = null;
    var state = { mode: 'auto', hidden: false, width: 260, debug: false, ready: false, nudge: 0 };
    Object.defineProperty(state, 'forced', {
      get: function () { return state.mode === 'shown'; },
      set: function (v) { state.mode = v ? 'shown' : 'auto'; }
    });

    /* ---------- persistence (nudge survives reloads) ---------- */

    function save() {
      try {
        if (window.chrome && chrome.storage && chrome.storage.local) {
          var o = {}; o[KEY_NUDGE] = state.nudge; chrome.storage.local.set(o);
        } else {
          localStorage.setItem(KEY_NUDGE, String(state.nudge));
        }
      } catch (err) { /* storage is a nicety, not a requirement */ }
    }

    function load() {
      try {
        if (window.chrome && chrome.storage && chrome.storage.local) {
          chrome.storage.local.get(KEY_NUDGE, function (o) {
            if (o && typeof o[KEY_NUDGE] === 'number') { state.nudge = o[KEY_NUDGE]; apply(); }
          });
        } else {
          var v = localStorage.getItem(KEY_NUDGE);
          if (v) state.nudge = parseInt(v, 10) || 0;
        }
      } catch (err) { /* ignore */ }
    }

    /* ---------- positioning ---------- */

    function apply() {
      refreshTheme();
      var m = window.DoorstepMeasure.measure();

      // Width: remembered, but never wider than a comfortable share of the window.
      var maxW = Math.max(200, Math.round(window.innerWidth * 0.28));
      var w = Math.min(state.width, maxW);
      frame.style.width = w + 'px';

      // Vertical: below Arena's header so we never cover its top bar.
      frame.style.top = m.headerH + 'px';

      // Horizontal: after Arena's sidebar. A thin rail is fine to sit behind;
      // an expanded sidebar means we yield completely.
      // A manual nudge, in case the measurement is a few px off. Persisted, so
      // one correction holds across reloads. Alt+Shift+← / → adjust it.
      // Vertical and horizontal both come from measurement, clamped so a wild
      // reading cannot push the panel off-screen.
      var sidebarW = Math.max(0, Math.min(m.sidebarW, Math.round(window.innerWidth * 0.4)));
      var left = Math.max(0, Math.min(sidebarW + state.nudge, window.innerWidth - w - 8));
      frame.style.left = left + 'px';

      // Yield to Arena's sidebar UNLESS the user has explicitly pulled the
      // panel up. Without this flag the next mutation would immediately undo
      // the click — the panel would flash and vanish, looking broken.
      // The user asked: re-toggling the hamburger should hand control back to
      // the layout. So a change in Arena's sidebar state clears any override.
      if (lastSidebarState !== null && lastSidebarState !== m.sidebarExpanded &&
          state.mode !== 'auto') {
        state.mode = 'auto';
      }
      lastSidebarState = m.sidebarExpanded;

      var shouldHide;
      if (state.mode === 'off') shouldHide = true;
      else if (state.mode === 'shown') shouldHide = false;
      else shouldHide = m.sidebarExpanded;   // 'auto'

      // 'shown' over an expanded sidebar is an overlay beside it.
      if (state.mode === 'shown' && m.sidebarExpanded) {
        frame.style.left = Math.max(m.sidebarW + 8, 12) + 'px';
      }

      var shouldYield = shouldHide;

      state.hidden = shouldYield;
      var overlay = state.mode === 'shown' && m.sidebarExpanded;
      host.classList.toggle('forced', overlay);
      frame.classList.toggle('pulled', overlay);
      frame.classList.toggle('hidden', shouldYield);
      host.classList.toggle('show-pill', shouldYield);
      syncPill(shouldYield);

      // The pill must not hide behind Arena's own chrome. If its sidebar is
      // open, sit to the right of it; otherwise a small offset from the edge.
      // (Sidebar open === panel hidden === the pill's only moment to matter.)
      var pillLeft = m.sidebarW > 0 ? m.sidebarW + 12 : 12;
      pill.style.left = pillLeft + 'px';

      // Keep the debug table current.
      // When the panel is hidden, one of two things stands in for it:
      //   something waiting → the bubble, carrying the actual request
      //   otherwise         → the small status pill
      var waiting = card && !card.hidden;
      syncBubble(shouldYield);
      if (shouldYield) {
        pill.style.display = waiting ? 'none' : 'flex';
        if (!waiting) pill.style.left = (m.sidebarW > 0 ? m.sidebarW + 12 : 12) + 'px';
      }

      if (state.debug) renderDebug(m, w, left);
      return m;
    }

    function renderDebug(m, w, left) {
      dbg.innerHTML = [
        '<h4>DOORSTEP — measured page</h4>',
        '<table>',
        row('header', m.headerDesc + ' · ' + m.headerH + 'px'),
        row('sidebar', m.sidebarDesc + ' · ' + m.sidebarW + 'px' +
            (m.sidebarExpanded ? ' <span class="bad">(expanded → panel yields)</span>'
                               : ' <span class="ok">(collapsed → panel shows)</span>')),
        row('composer', m.composerDesc),
        row('panel', 'left ' + left + 'px, width ' + w + 'px, top ' + m.headerH + 'px'),
        row('nudge', state.nudge + 'px &nbsp;<span style="color:#62626b">Alt+Shift+← / →</span>'),
        row('viewport', m.viewport[0] + ' × ' + m.viewport[1]),
        row('theme', (function () {
          var p = window.DoorstepTheme.palette();
          return p.scheme + ' · canvas ' + p.bg + ' · text ' + p.text +
                 '<span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:' + p.bg +
                 ';margin-left:6px;vertical-align:middle"></span>';
        })()),
        row('bubble', (bubble && bubble.classList.contains('on'))
          ? '<span class="ok">showing request</span>' : '<span class="bad">hidden</span>'),
        row('toggle', m.toggleDesc + (m.toggleDesc === 'none'
          ? ' <span class="bad">— "open panel" cannot collapse the sidebar</span>'
          : ' <span class="ok">— used by "open panel"</span>')),
        row('mode', state.mode === 'auto'
          ? '<span class="ok">auto (follows the layout)</span>'
          : '<span class="bad">' + state.mode + ' (user override)</span>'),
        row('pill at', 'left ' + pill.style.left + ' · bottom 12px'),
        row('pill', (function () {
          var shown = pill && getComputedStyle(pill).display !== 'none';
          return (shown ? '<span class="ok">visible</span>' : '<span class="bad">hidden</span>') +
                 ' · panel ' + (state.hidden ? 'hidden' : 'shown');
        })()),
        row('composer', (function () {
          var ci = m.composerInfo;
          if (!ci) return '<span class="bad">none</span>';
          return ci.desc + (ci.isProseMirror ? ' <span class="ok">· ProseMirror</span>' : '');
        })()),
        row('reply', m.lastReply
          ? m.lastReply.chars + ' chars · ' + m.lastReply.desc
          : '<span class="bad">not found</span>'),
        row('attached', document.getElementById('doorstep-host') ? 'yes' : 'NO — re-attach failed'),
        '</table>',
        '<h4 style="margin-top:10px">toggle with Alt+Shift+D · debug with Alt+Shift+X</h4>'
      ].join('');
    }

    function row(k, v) {
      return '<tr><td>' + k + '</td><td>' + v + '</td></tr>';
    }

    function hide(h) {
      state.hidden = h;
      frame.classList.toggle('hidden', h);
      host.classList.toggle('show-pill', h);
      syncPill(h);
    }

    /* Belt and braces. The :host(.show-pill) rule is what should show the pill,
     * but a CSS regression there is silent and confusing, so we also drive the
     * style inline. If these two ever disagree, the inline value wins. */
    function syncPill(show) {
      if (!pill) return;
      pill.style.display = show ? 'flex' : 'none';
      if (show) {
        var waiting = !card.hidden;
        pillText.textContent = waiting ? '1 approval' : 'idle';
        var dotEl = root.getElementById('dzPillDot');
        if (dotEl) dotEl.className = 'dot ' + (waiting ? 'waiting' : 'idle');
      }
    }

    /* ---------- wiring ---------- */

    root.getElementById('dzRun').addEventListener('click', function () {
      card.hidden = true;
      setTimeout(function () {
        undo.disabled = false;
        visited.textContent = 'demo: 4 files would move · looked in Downloads, Pictures';
        apply();
      }, 900);
    });

    root.getElementById('dzSkip').addEventListener('click', function () {
      card.hidden = true;
      visited.textContent = 'demo: skipped (nothing is connected yet)';
      apply();
    });

    undo.addEventListener('click', function () {
      undo.disabled = true;
      visited.textContent = 'demo: reverted';
    });

    pill.addEventListener('click', function () {
      // Toggle: visible → close, hidden → show.
      state.mode = state.hidden ? 'shown' : 'off';
      apply();
      // Bring the pending request into view rather than making the user hunt.
      if (card && !card.hidden) {
        try { card.scrollIntoView({ block: 'nearest' }); } catch (e) {}
      }
    });

    function closePanel() {
      state.mode = 'off';     // stay closed until the pill or the hamburger
      apply();
    }

    // Two ways to close: the header X and the footer one (where the cursor is).
    root.getElementById('dzClose').addEventListener('click', closePanel);
    root.getElementById('dzCloseFoot').addEventListener('click', closePanel);

    // The bubble's buttons act on the same pending request as the panel's card.
    root.getElementById('dzBubbleRun').addEventListener('click', function () {
      root.getElementById('dzRun').click();
      syncBubble(false);
      apply();
    });

    root.getElementById('dzBubbleSkip').addEventListener('click', function () {
      root.getElementById('dzSkip').click();
      syncBubble(false);
      apply();
    });

    /* "open panel" must not pin our panel over Arena's sidebar — that was the
     * stuck-looking overlay. The panel's only home is the strip their collapsed
     * sidebar leaves, so collapse theirs, then let the normal yield logic show
     * ours. If we cannot find their toggle, say so plainly instead of guessing. */
    function openPanel() {
      var m = window.DoorstepMeasure.measure();

      if (!m.sidebarExpanded) {           // already collapsed: just show it
        state.mode = 'auto';
        apply();
        return 'shown';
      }

      var toggle = window.DoorstepMeasure.toggle();
      if (!toggle) {
        visited.textContent = 'could not find Arena\'s sidebar button — press Alt+Shift+D';
        apply();
        return 'no-toggle';
      }

      toggle.click();
      state.mode = 'auto';

      // Arena collapses asynchronously; re-measure once it has.
      setTimeout(apply, 120);
      setTimeout(apply, 420);
      return 'collapsed-sidebar';
    }

    root.getElementById('dzBubbleMore').addEventListener('click', openPanel);

    /* ---------- step 3a: the chat adapter ---------- */

    var readBtn = root.getElementById('dzRead');
    var followBtn = root.getElementById('dzFollow');
    var followNote = root.getElementById('dzFollowNote');
    var chatRows = root.getElementById('dzChatRows');
    var chatNote = root.getElementById('dzChatNote');

    function chatRow(label, value, cls) {
      var row = document.createElement('div');
      row.className = 'r';
      var b = document.createElement('b');
      b.textContent = label;
      var span = document.createElement('span');
      if (cls) span.className = cls;
      span.textContent = value;
      row.appendChild(b);
      row.appendChild(span);
      return row;
    }

    function setChatRows(rows) {
      chatRows.innerHTML = '';
      rows.forEach(function (r) { chatRows.appendChild(chatRow(r[0], r[1], r[2])); });
    }

    function refreshChatState() {
      /* Always on: there is no switch to find and no state to explain.
       * Watching starts with the panel and stays on. */
      readBtn.disabled = false;
      var m = window.DoorstepMeasure.measure();
      var ci = m.composerInfo;
      setChatRows([
        ['composer', ci ? ci.desc + (ci.isProseMirror ? ' · ProseMirror' : '') : 'none',
          ci ? 'ok' : 'bad'],
        ['sender', (m.lastReply && m.lastReply.role) || 'unknown',
          m.lastReply && m.lastReply.role === 'assistant' ? 'ok' : 'bad'],
        ['last reply', m.lastReply ? m.lastReply.chars + ' chars' : 'not found',
          m.lastReply ? 'ok' : 'bad'],

      ]);
    }

    /* One follow-up after the next answer. Deliberately one: this is an
     * experiment about whether Agent Mode accepts a typed message, not a loop. */
    var TEST_FOLLOW_UP = 'Doorstep follow-up test. Reply with exactly: FOLLOW-UP OK';
    /* Same text every round, so consecutive rounds can be compared. */
    var TEST_LOOP_PROMPT = 'Doorstep loop test. Reply with exactly: FOLLOW-UP OK';
    followBtn.addEventListener('click', function () {
      var cur = window.DoorstepChat.followUp();
      if (cur.loop) {
        followNote.style.display = 'block';
        followNote.textContent = 'A loop is running (round ' + (cur.step + 1) + ' of ' + cur.of +
          '). Press Stop loop first — a single follow-up would replace it.';
        return;
      }
      if (cur.queued) {
        window.DoorstepChat.cancelFollowUp();
        followBtn.textContent = 'Follow-up: one';
        followNote.style.display = 'block';
        followNote.textContent = 'Cancelled. Nothing will be sent.';
        return;
      }
      if (!window.DoorstepChat.canType()) {
        followNote.style.display = 'block';
        followNote.textContent = 'No composer right now — Arena\'s feedback card is in the way. Dismiss it and press again.';
        return;
      }
      var started = window.DoorstepChat.followOnce(TEST_FOLLOW_UP, function (res) {
        followBtn.textContent = 'Follow-up: one';
        followNote.style.display = 'block';
        if (res.ok) {
          followNote.textContent = 'Sent — confirmed by a new message in the transcript. Waiting for the reply.';
        } else if (res.retrying) {
          followNote.textContent = 'Arena is not accepting the message yet (' +
            res.reason + '). Retrying — dismiss the feedback card if it is up.';
        } else if (res.reason === 'COMPOSER_CLEARED_UNPROVEN') {
          followNote.textContent = 'The composer emptied but no message appeared — ' +
            'that is not a send. Retrying with the send button.';
        } else if (res.reason === 'TEXT_REJECTED') {
          followNote.textContent = 'The editor discarded the text after it was pasted. Not a send.';
        } else if (res.reason === 'STILL_IN_COMPOSER') {
          followNote.textContent = 'The text is still in the box — the press did nothing. ' +
            'Copy the report: it records what buttons existed at that moment.';
        } else {
          followNote.textContent = 'Could not send: ' + res.reason;
        }
      });
      if (started.refused) {
        followNote.style.display = 'block';
        followNote.textContent = 'Already running: ' + started.refused;
        return;
      }
      followBtn.textContent = 'Follow-up: queued';
      followNote.style.display = 'block';
      followNote.textContent = 'Will send one message after the next reply arrives.';
    });

    /* The loop. Same message each round: the model is asked to reply in a fixed
     * format, so a chain of rounds is comparable — round 3 looking like round 1
     * is the point. */
    var loopBtn = root.getElementById('dzLoop');
    var loopSteps = 3;
    if (loopBtn) {
      loopBtn.addEventListener('click', function () {
        var st = window.DoorstepChat.followUp();
        if (st.loop || st.queued) {
          window.DoorstepChat.cancelFollowUp();
          loopBtn.textContent = 'Loop: ' + loopSteps;
          followNote.style.display = 'block';
          followNote.textContent = 'Loop stopped after ' + st.sent + ' send(s).';
          return;
        }
        if (!window.DoorstepChat.canType()) {
          followNote.style.display = 'block';
          followNote.textContent = 'No composer right now. Dismiss the feedback card and press again.';
          return;
        }
        var started = window.DoorstepChat.followLoop(TEST_LOOP_PROMPT, loopSteps);
        if (started.refused) {
          followNote.style.display = 'block';
          followNote.textContent = 'Already running: ' + started.refused;
          return;
        }
        loopBtn.textContent = 'Stop loop';
        followNote.style.display = 'block';
        followNote.textContent = 'Looping ' + loopSteps + ' rounds. Each round waits for a reply, then sends once.';
      });
    }
    window.addEventListener('doorstep:loop', function (e) {
      var d = e.detail || {};
      if (!loopBtn) return;
      if (d.result === 'waiting') {
        followNote.textContent = 'Round ' + d.step + ' of ' + d.of + ' — waiting for the reply.';
      } else if (d.result === 'done') {
        loopBtn.textContent = 'Loop: ' + loopSteps;
        followNote.textContent = 'Loop finished: ' + d.sent + ' of ' + (d.of || loopSteps) + ' rounds sent.';
      } else if (d.result === 'armed') {
        followNote.textContent = 'Loop armed for ' + d.steps + ' rounds. Waiting for the next reply.';
      }
    });

    readBtn.addEventListener('click', function () {
      chatNote.textContent = 'Waiting for the reply to stop changing…';
      setChatRows([['reading', '…']]);
      window.DoorstepChat.waitForReply(function (res) {
        if (!res || !res.ok) {
          setChatRows([
            ['read', 'failed', 'bad'],
            ['reason', (res && res.reason) || 'unknown', 'bad']
          ]);
          chatNote.textContent = res && res.reason === 'TIMEOUT'
            ? 'No stable reply appeared within 90s. Nothing was parsed.'
            : 'Could not read a reply.';
          return;
        }
        setChatRows([
          ['read', res.chars + ' chars', 'ok'],
          ['starts', res.text.slice(0, 60) + (res.text.length > 60 ? '…' : '')],
          ['note', 'reported only — not parsed, not sent']
        ]);
        chatNote.textContent = 'Read a complete reply. Nothing was done with it.';
        console.log('[doorstep] last reply text:', res.text);
      });
    });

    /* Auto mode: every time a *new* assistant reply settles, report it here.
     * For step 3a this only prints. The daemon (step 3b) will be the consumer. */
    /* Two persistent blocks: the counters (always there, always updating) and
     * the last report (replaced only when a new one arrives). Previously the
     * report REPLACED everything, so exactly when you needed to know whether
     * detection was alive, the evidence disappeared. */
    var statsBox = document.createElement('div');
    statsBox.className = 'chat-rows';
    var reportBox = document.createElement('div');
    reportBox.className = 'chat-rows';
    chatRows.appendChild(statsBox);
    chatRows.appendChild(reportBox);

    /* One button that produces everything needed to debug a report:
     * measurements, counters, the recent event log, and a description of every
     * candidate on the page. No shortcuts to learn. */
    function buildReport() {
      var m = window.DoorstepMeasure.measure();
      var st = window.DoorstepChat.stats();
      var ev = window.DoorstepChat.events();

      // Every element that looked like a message, with why it was accepted or not.
      var cands = [];
      try {
        var nodes = document.querySelectorAll(
          '.prose, [class*="prose"], [class*="markdown"], [data-message-author-role], [data-role], article');
        for (var i = 0; i < nodes.length && cands.length < 25; i++) {
          var el = nodes[i];
          var text = (el.innerText || '').trim();
          if (!text) continue;
          cands.push({
            desc: window.DoorstepMeasure.describe(el),
            chars: text.length,
            role: window.DoorstepMeasure.roleOf(el),
            chrome: window.DoorstepMeasure.isChrome(el),
            label: window.DoorstepMeasure.looksLikeLabel(text),
            score: window.DoorstepMeasure.replyScore(el, window.DoorstepMeasure.roleOf(el)),
            starts: text.slice(0, 50)
          });
        }
      } catch (e) { /* reporting must never throw */ }

      /* The whole transcript's anatomy, in one pass.
       *
       * Six releases of this step were spent guessing at wrappers from class
       * names that are identical across the prompt, the reasoning and the
       * answer. This walks up from EVERY visible message-ish node, records the
       * distinct ancestor shapes, and counts how many messages each wrapper
       * contains. A wrapper that holds exactly one message is the message
       * block — that is the element the code should be keyed to.
       */
      var wrappers = null;
      try {
        var seen = {}, list = [];
        var nodes = document.querySelectorAll(
          '.prose, [class*="prose"], [class*="markdown"], [data-message-author-role], [data-role], article, [contenteditable]');
        for (var wi = 0; wi < nodes.length; wi++) {
          var w = nodes[wi];
          if (!w.innerText || !w.innerText.trim()) continue;
          var up = w, level = 0;
          while (up && up !== document.body && level < 7) {
            var key = up.tagName + '|' + String(up.className || '');
            if (!seen[key]) {
              seen[key] = true;
              var msgs = 0;
              try {
                msgs = up.querySelectorAll('.prose, [class*="prose"], [class*="markdown"]').length;
              } catch (e) { msgs = -1; }
              if (list.length < 40) {
                var attrs = {};
                for (var ai = 0; ai < up.attributes.length; ai++) {
                  var at = up.attributes[ai];
                  if (/^(class|style)$/.test(at.name)) continue;
                  if (/^(id|role|data-|aria-|key)/.test(at.name)) attrs[at.name] = String(at.value).slice(0, 60);
                }
                list.push({
                  level: level,
                  tag: up.tagName.toLowerCase(),
                  cls: String(up.className || '').slice(0, 150),
                  attrs: attrs,
                  messagesInside: msgs,
                  len: (up.innerText || '').trim().length,
                  color: (function () {
                    try { return getComputedStyle(up).color; } catch (e) { return null; }
                  })(),
                  bg: (function () {
                    try { return getComputedStyle(up).backgroundColor; } catch (e) { return null; }
                  })()
                });
              }
            }
            up = up.parentElement; level++;
          }
        }
        wrappers = list;
      } catch (e) { wrappers = null; }

      /* The structure around the chosen reply. Every bug in this step came
       * from inferring the DOM from class names; 25 candidates all read
       * 'div.prose.prose-pre:bg-transparent'. This prints the real thing —
       * the ancestor chain, the wrapper's children, and the element itself —
       * so the structure does not have to be guessed or pasted by hand. */
      var structure = null;
      try {
        var chosen = m.lastReply && m.lastReply.el;
        if (chosen) {
          var path = [], n = chosen, d = 0;
          while (n && n !== document.body && d < 8) {
            path.push({
              tag: n.tagName.toLowerCase(),
              cls: String(n.className || '').slice(0, 120),
              attrs: (function () {
                var o = {};
                for (var a = 0; a < n.attributes.length; a++) {
                  var at = n.attributes[a];
                  if (/^(class|style)$/.test(at.name)) continue;
                  if (/^(id|role|data-|aria-)/.test(at.name)) o[at.name] = String(at.value).slice(0, 60);
                }
                return o;
              })(),
              color: (function () {
                try { return getComputedStyle(n).color; } catch (e) { return null; }
              })(),
              len: (n.innerText || '').trim().length
            });
            n = n.parentElement; d++;
          }
          var parent = chosen.parentElement;
          var kids = [];
          if (parent) {
            for (var k = 0; k < parent.children.length && kids.length < 12; k++) {
              var kid = parent.children[k];
              var kt = (kid.innerText || '').trim();
              kids.push({
                tag: kid.tagName.toLowerCase(),
                cls: String(kid.className || '').slice(0, 120),
                len: kt.length,
                starts: kt.slice(0, 40)
              });
            }
          }
          structure = {
            path: path,
            siblingsOfChosen: kids,
            chosenHTML: (chosen.outerHTML || '').slice(0, 3000),
            parentHTML: (parent && parent.outerHTML || '').slice(0, 4000)
          };
        }
      } catch (e) { /* structure is a nice-to-have, never fatal */ }

      return {
        version: (chrome.runtime && chrome.runtime.getManifest)
          ? chrome.runtime.getManifest().version : '?',
        url: location.href,
        when: new Date().toISOString(),
        page: {
          header: m.headerDesc + ' ' + m.headerH + 'px',
          sidebar: m.sidebarDesc + ' ' + m.sidebarW + 'px' +
                   (m.sidebarExpanded ? ' (expanded)' : ' (collapsed)'),
          toggle: m.toggleDesc,
          composer: m.composerInfo,
          theme: window.DoorstepTheme.palette(),
          viewport: m.viewport
        },
        panel: { mode: state.mode, hidden: state.hidden, nudge: state.nudge },
        editables: (function () {
          try {
            var out = [];
            var eds = document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]');
            for (var ei = 0; ei < eds.length && out.length < 10; ei++) {
              var er = eds[ei].getBoundingClientRect();
              out.push({
                desc: window.DoorstepMeasure.describe(eds[ei]),
                box: [Math.round(er.width), Math.round(er.height), Math.round(er.top)],
                visible: window.DoorstepMeasure.isVisible ? window.DoorstepMeasure.isVisible(eds[ei]) : null
              });
            }
            return out;
          } catch (e) { return null; }
        })(),
        detection: { chosen: m.lastReply ? { desc: m.lastReply.desc, chars: m.lastReply.chars } : null, stats: st, events: ev },
        candidates: cands,
        wrappers: wrappers,
        structure: structure
      };
    }

    var copyBtn = document.createElement('button');
    copyBtn.className = 'btn';
    copyBtn.textContent = 'Copy report';
    copyBtn.style.fontSize = '10.5px';
    copyBtn.style.padding = '3px 9px';
    var snapBtn = root.getElementById('dzSnapshot');
    if (snapBtn) {
      snapBtn.addEventListener('click', function () {
        var text = '';
        try { text = window.DoorstepSnapshot.snapshot(); }
        catch (e) { text = 'snapshot failed: ' + (e && e.stack || e); }
        var done = function () {
          snapBtn.textContent = 'Copied ✓';
          setTimeout(function () { snapBtn.textContent = 'Copy page snapshot'; }, 1500);
        };
        if (navigator.clipboard) {
          navigator.clipboard.writeText(text).then(done, function () { console.log(text); done(); });
        } else { console.log(text); done(); }
        console.log('[doorstep] snapshot:\n' + text);
      });
    }

    /* The trace, in one line: what the adapter did, in what order, and whether
     * the tab was hidden at the time. This is the only way a background-tab run
     * can be checked after the fact instead of remembered. */
    var traceBtn = root.getElementById('dzTrace');
    if (traceBtn) {
      traceBtn.addEventListener('click', function () {
        var tr = null;
        try { tr = window.DoorstepChat.trace(); } catch (e) { tr = { error: String(e) }; }
        var text = JSON.stringify(tr, null, 2);
        var done = function () {
          traceBtn.textContent = 'Copied ✓';
          setTimeout(function () { traceBtn.textContent = 'Copy trace'; }, 1500);
        };
        if (navigator.clipboard) {
          navigator.clipboard.writeText(text).then(done, function () { console.log(text); done(); });
        } else { console.log(text); done(); }
        console.log('[doorstep] trace:\n' + text);
        paintTrace();
      });
    }

    /* Live, so a run can be watched without copying anything: the count of
     * events that happened while the tab was hidden is the whole question. */
    function paintTrace() {
      var box = root.getElementById('dzTraceBox');
      if (!box) return;
      var tr;
      try { tr = window.DoorstepChat.trace(); } catch (e) { return; }
      var last = tr.events.length ? tr.events[tr.events.length - 1] : null;
      box.innerHTML = '';
      box.appendChild(chatRow('tab', tr.visibility, tr.visibility === 'hidden' ? 'bad' : 'ok'));
      box.appendChild(chatRow('hidden events',
        tr.hiddenEvents + ' of ' + tr.ofEvents,
        tr.hiddenEvents > 0 ? 'ok' : ''));
      box.appendChild(chatRow('observer', tr.observing ? 'on' : 'off', tr.observing ? 'ok' : 'bad'));
      box.appendChild(chatRow('loop',
        tr.follow.loop ? ('round ' + (tr.follow.step + 1) + ' of ' + tr.follow.of +
                          (tr.follow.queued ? ' · sending' : ' · waiting')) : 'idle'));
      if (last) {
        box.appendChild(chatRow('last event',
          last.t + ' ' + last.kind + (last.result ? ' · ' + last.result : '') +
          (last.vis === 'hidden' ? ' · while hidden' : ''),
          last.vis === 'hidden' ? 'ok' : ''));
      }
    }
    setInterval(paintTrace, 1000);
    paintTrace();

    copyBtn.addEventListener('click', function () {
      var text = JSON.stringify(buildReport(), null, 2);
      var done = function () { copyBtn.textContent = 'Copied ✓'; setTimeout(function () { copyBtn.textContent = 'Copy report'; }, 1500); };
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(done, function () { console.log(text); done(); });
      } else { console.log(text); done(); }
      console.log('[doorstep] report:', text);
    });
    root.getElementById('dzChat').appendChild(copyBtn);

    function paintStats() {
      var st = window.DoorstepChat.stats();
      var ev = window.DoorstepChat.events();
      var lastSkip = null;
      for (var i = ev.length - 1; i >= 0; i--) {
        if (ev[i].kind === 'skip' || ev[i].kind === 'report') { lastSkip = ev[i]; break; }
      }
      var rows = [
        ['seen', st.candidates + ' found · ' + st.reports + ' reported' +
                 (st.sinceLastReport !== null ? ' · ' + st.sinceLastReport + 's ago' : '')],
        ['last', lastSkip
          ? (lastSkip.kind === 'report'
              ? 'reported'
              : 'skipped · ' + lastSkip.why + (lastSkip.ms ? ' · ' + lastSkip.ms + 'ms' : ''))
          : 'nothing yet',
         lastSkip && lastSkip.kind === 'report' ? 'ok' : ''],
        ['mode', st.auto ? 'watching' : 'paused', st.auto ? 'ok' : 'bad'],
        ['send', window.DoorstepChat.canType() ? 'ready' : 'blocked · no composer',
         window.DoorstepChat.canType() ? 'ok' : 'bad']
      ];
      statsBox.innerHTML = '';
      rows.forEach(function (r) { statsBox.appendChild(chatRow(r[0], r[1], r[2])); });
    }
    setInterval(paintStats, 1000);
    paintStats();

    window.DoorstepChat.onReply(function (res) {
      reportBox.innerHTML = '';
      if (!res || !res.ok) {
        reportBox.appendChild(chatRow('auto', 'parse failed', 'bad'));
        return;
      }
      [
        ['last', 'new reply', 'ok'],
        ['chars', String(res.chars)],
        ['starts', res.text.slice(0, 60) + (res.text.length > 60 ? '…' : '')]
      ].forEach(function (r) { reportBox.appendChild(chatRow(r[0], r[1], r[2])); });
      chatNote.textContent = 'Caught a finished reply. Nothing was done with it.';
      console.log('[doorstep] auto reply text:', res.text);
      paintStats();
    });

    /* Turn the adapter on as soon as the panel is up. Nothing to press. */
    window.DoorstepChat.arm();
    window.DoorstepChat.setAuto(true);
    refreshChatState();

    root.getElementById('dzDbgClose').addEventListener('click', function () {
      state.debug = false;
      host.classList.remove('show-debug');
    });

    document.addEventListener('keydown', function (e) {
      /* Our own Escape handling must not reach the page. Arena's feedback card
       * shows "Esc ✕" and closes on Escape; if our listener let the key bubble
       * we would be closing their card for them, which is the one thing we
       * promised not to do. Stop the event when we act on it, leave it alone
       * when we don't. */
      if (e.key === 'Escape') {
        if (state.mode === 'off' && state.hidden) return;   // not ours to eat
        state.mode = state.hidden ? 'auto' : 'off';
        apply();
        e.stopPropagation();
        return;
      }
      if (!e.altKey || !e.shiftKey) return;
      if (e.key === 'D' || e.key === 'd') {
        e.preventDefault();
        // Explicit toggle.
        state.mode = state.hidden ? 'shown' : 'off';
        apply();
      } else if (e.key === 'X' || e.key === 'x') {
        e.preventDefault();
        state.debug = !state.debug;
        host.classList.toggle('show-debug', state.debug);
        if (state.debug) apply();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        state.nudge += 8;
        save(); apply();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        state.nudge -= 8;
        save(); apply();
      }
    });

    /* ---------- keep it correct as the page changes ---------- */

    var pending = null;
    function schedule() {
      if (pending) return;
      pending = requestAnimationFrame(function () {
        pending = null;
        apply();
      });
    }

    window.addEventListener('resize', schedule, { passive: true });

    // Arena re-lays-out when its sidebar opens/closes and when messages arrive.
    var mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });

    /* ---------- handles for a human ---------- */

    window.__doorstep = {
      measure: apply,
      report: function () {
        var r = window.DoorstepMeasure.measure();
        console.log(r);
        return r;
      },
      copy: function () {
        var text = JSON.stringify(window.DoorstepMeasure.measure(), null, 2);
        if (navigator.clipboard) navigator.clipboard.writeText(text);
        console.log(text);
        return 'copied';
      },
      /* Kept for the console; the overlay mode is gone on purpose. */
      show: function () { return openPanel(); },
      release: function () { state.mode = 'auto'; apply(); return 'auto'; },
      mode: function (m) { state.mode = m || 'auto'; apply(); return state.mode; },
      toggle: function () { return window.DoorstepMeasure.toggle(); },
      nudge: function (px) { state.nudge = Number(px) || 0; save(); apply(); return state.nudge; },
      debug: function (on) {
        state.debug = on !== false;
        host.classList.toggle('show-debug', state.debug);
        apply();
      },
      panel: function () { return root; },
      feedback: function () {
        var card = null;
        try { card = window.DoorstepMeasure.feedbackCard(); } catch (e) {}
        return {
          present: !!card,
          perfTarget: card ? (card.getAttribute('data-perf-target') || null) : null,
          text: card ? (card.innerText || '').slice(0, 80) : null
        };
      },
      feedbackClose: function () { return window.DoorstepMeasure.dismissFeedback(); },
      chat: function () { return window.DoorstepChat.probe(); },
      dismissFeedback: function () { return window.DoorstepMeasure.dismissFeedback(); },
      report: function () { return buildReport(); },
      trace: function () { return window.DoorstepChat.trace(); },
      arm: function () { return window.DoorstepChat.arm(); },
      disarm: function () { return window.DoorstepChat.disarm(); }
    };

    apply();
    load();
    state.ready = true;

    // One re-measure shortly after load: Arena mounts its chrome asynchronously,
    // so the first measurement is often taken before the sidebar exists.
    setTimeout(apply, 300);
    setTimeout(apply, 1200);

    log('ready — Alt+Shift+D toggle · Alt+Shift+X debug · Alt+Shift+←/→ nudge · __doorstep.copy()');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
