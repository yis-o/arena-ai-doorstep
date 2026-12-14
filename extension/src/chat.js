/* Doorstep — the chat adapter (step 3a).
 *
 * Reads the assistant's last message, and types into the composer.
 *
 * Deliberate limits for this step:
 *   - it never decides anything. No policy, no tool calls, no daemon.
 *   - it is OFF until the user arms it. Reading a live conversation is the first
 *     thing here that can act on its own, so it is opt-in per session.
 *   - when detection is unsure it does nothing and says so. A partial reply that
 *     gets parsed later is worse than a missed one.
 *
 * The composer is a ProseMirror (Tiptap) div, not a textarea: assigning
 * `.value` does nothing. ProseMirror does honour `execCommand('insertText')`
 * and `beforeinput`, so those are tried in that order, with synthetic keys last.
 */
(function (global) {
  'use strict';

  var USER_TURN = '[data-user-message-layout]';

  var QUIET_MS = 700;        // text must be stable this long to count as finished
  var MIN_STABLE_MS = 2000;  // legacy floor, kept only for the settle check
  var POLL_MS = 150;
  var HARD_MS = 90000;       // give up rather than wait forever

  var armed = false;
  var watching = false;
  var auto = false;          // run on every completed reply, without a click
  var autoTimer = null;
  var onReply = null;        // callback set by main.js
  var lastSeen = '';
  var lastChange = 0;
  var startedAt = 0;
  var timer = null;
  var onDone = null;

  function log() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('%c[doorstep/chat]', 'color:#e0a33e;font-weight:700');
    console.log.apply(console, a);
  }

  /* ---------- reading ---------- */

  function lastReplyText() {
    var m = global.DoorstepMeasure.measure();
    var found = global.DoorstepMeasure.findLastReply(m.composerEl);
    return found ? found.text : null;
  }

  /* Watch the last reply until it stops changing. Reports, never parses. */
  function waitForReply(done) {
    if (!armed) { done({ ok: false, reason: 'NOT_ARMED' }); return; }
    if (watching) { done({ ok: false, reason: 'ALREADY_WATCHING' }); return; }

    watching = true;
    lastSeen = '';
    lastChange = Date.now();
    startedAt = Date.now();

    function tick() {
      var text = lastReplyText();
      var now = Date.now();

      if (text && text !== lastSeen) {
        lastSeen = text;
        lastChange = now;
      }

      var quiet = text && (now - lastChange >= QUIET_MS);
      var expired = (now - startedAt) > HARD_MS;

      if (quiet) {
        watching = false;
        clearInterval(timer);
        done({ ok: true, text: lastSeen, chars: lastSeen.length });
        return;
      }

      if (expired) {
        watching = false;
        clearInterval(timer);
        // Unknown, not empty. Never hand a possibly-partial reply onward.
        done({ ok: false, reason: 'TIMEOUT' });
      }
    }

    timer = setInterval(tick, POLL_MS);
    tick();
  }

  /* ---------- writing ---------- */

  /* ProseMirror ignores `.value`. Try, in order:
   *   1. focus + execCommand('insertText')   ← ProseMirror listens to this
   *   2. a beforeinput + input pair
   *   3. synthetic key events (slowest, lossiest)
   */
  /* The composer is a Tiptap/ProseMirror editor.
   *
   * v0.8.1's insertion "worked" — it returned ok with 57 chars — and the editor
   * was EMPTY afterwards (snapshot: `empty: true`). ProseMirror keeps its own
   * document state; putting text in the DOM behind its back leaves the editor
   * believing it is empty, so the text is discarded and Send never enables.
   * That is why the composer never emptied: there was nothing in it to send.
   *
   * So the order is now: ask ProseMirror itself, then let the browser's editing
   * commands do it properly, and only then fall back to the DOM. And whatever
   * happens, VERIFY by reading the editor back.
   */
  function pmView(el) {
    try {
      if (el.pmViewDesc && el.pmViewDesc.view) return el.pmViewDesc.view;
      if (el.editor && el.editor.view) return el.editor.view;      // tiptap
      if (el.__tiptap && el.__tiptap.view) return el.__tiptap.view;
      var keys = Object.keys(el);
      for (var i = 0; i < keys.length; i++) {
        if (/^__reactFiber$|^__vueParentComponent$/.test(keys[i])) {
          var f = el[keys[i]];
          for (var d = 0; d < 20 && f; d++, f = f.return || f.parent) {
            var st = f.memoizedProps || f.memoizedState;
            if (st && st.editor && st.editor.view) return st.editor.view;
          }
        }
      }
    } catch (e) {}
    return null;
  }

  function selectAllIn(el) {
    try {
      el.focus();
      var sel = document.getSelection();
      var r = document.createRange();
      r.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(r);
      return true;
    } catch (e) { return false; }
  }

  function typeIntoComposer(text) {
    var m = global.DoorstepMeasure.measure();
    var el = m.composerEl;
    if (!el) return { ok: false, reason: 'NO_COMPOSER' };

    var tried = [];

    /* 0 — ProseMirror's own API. This is the only route that keeps the editor's
     * document state in step with the DOM. */
    var view = pmView(el);
    lastPm = !!(view && view.dispatch && view.state);
    if (view && view.dispatch && view.state && view.state.schema) {
      tried.push('pm');
      try {
        var schema = view.state.schema;
        var doc = schema.text(text);
        view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, doc));
        view.focus();
        if ((el.innerText || '').trim()) return done('pm');
      } catch (e) { /* try the next route */ }
    }

    /* 1 — the browser's own editing command, with a real selection. */
    tried.push('execCommand');
    /* Careful: document.execCommand('selectAll') selects the ENTIRE document,
     * not just the editor, and the insertText that follows replaces whatever is
     * selected. Collapse to the end of the editor instead. */
    try {
      el.focus();
      var sel = document.getSelection();
      var r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);                 // caret at the end, nothing selected
      sel.removeAllRanges();
      sel.addRange(r);
    } catch (e) {}
    try { document.execCommand('insertText', false, text); } catch (e) {}
    if ((el.innerText || '').trim()) return done('execCommand');

    /* 2 — literal key presses. Slow, but ProseMirror cannot tell them from a
     * person typing, which is the point. */
    tried.push('keys');
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      var code = ch === '\n' ? 13 : ch.charCodeAt(0);
      var keyOpts = { key: ch === '\n' ? 'Enter' : ch, bubbles: true, cancelable: true };
      var kd = new KeyboardEvent('keydown', keyOpts);
      try { Object.defineProperty(kd, 'keyCode', { get: function () { return code; } }); } catch (e) {}
      el.dispatchEvent(kd);
      try {
        el.dispatchEvent(new InputEvent('beforeinput', {
          inputType: 'insertText', data: ch, bubbles: true, cancelable: true
        }));
      } catch (e) {}
      try { document.execCommand('insertText', false, ch); } catch (e) {}
      try {
        el.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ch, bubbles: true }));
      } catch (e) {}
      el.dispatchEvent(new KeyboardEvent('keyup', keyOpts));
      if ((el.innerText || '').trim().length > text.length * 4) break;
    }
    if ((el.innerText || '').trim()) return done('keys');

    return { ok: false, reason: 'INSERT_FAILED', tried: tried.join(',') };

    function done(via) {
      var got = (el.innerText || '').trim();
      return { ok: true, via: via, chars: got.length, preview: got.slice(0, 80), tried: tried.join(',') };
    }
  }

  /* Sending. Two things went wrong here before, both reported:
   *
   * 1. dispatching keydown on the editor "succeeded" but sent nothing, and the
   *    result was still recorded as SENT. The text stayed in the composer.
   * 2. The send button may exist and be disabled (empty editor, or Arena's
   *    feedback card taking over), so finding a button is not enough.
   *
   * So: try the button, else the key; then CHECK that the composer actually
   * emptied. Reporting success without verifying is how a failure gets
   * mistaken for a success. */
  /* Find Send. The snapshot settled this: the composer's row holds only
   * "Add files and connections", "Mode" and a disabled "Model" — no Send. The
   * arrow lives further out (the page publishes [data-perf-target="composer"]
   * around the whole input area) and, in this app, appears only once there is
   * something to send, with no aria-label at all.
   *
   * So: search the composer's published container, not its immediate row, and
   * match by position — a small control at the row's right edge — as well as by
   * label. */
  function composerScope(composer) {
    try {
      var published = composer.closest('[data-perf-target="composer"]');
      if (published) return published;
    } catch (e) {}
    var scope = composer;
    for (var up = 0; up < 8 && scope; up++) {
      if (scope.querySelectorAll('button').length >= 2) break;
      scope = scope.parentElement;
    }
    return scope || composer;
  }

  function isSendish(b, rowBox) {
    var label = ((b.getAttribute('aria-label') || '') + ' ' + (b.title || '')).trim();
    if (/send|submit|отправ/i.test(label)) return true;
    if (b.getAttribute('type') === 'submit') return true;
    if (/add files|attach|mode|model|microphone|dictate|voice|stop/i.test(label)) return false;
    var box = b.getBoundingClientRect();
    if (!box || box.width <= 0) return false;
    // Small, unlabelled, and at the right-hand end of the composer row.
    var small = box.width <= 48 && box.height <= 48;
    var rightSide = rowBox ? box.left > rowBox.left + rowBox.width * 0.6 : true;
    // A labelled button that is not Send is something else (Copy, Mode, ...).
    if (label) return false;
    return small && rightSide;
  }

  function sendButton(composer) {
    var scope = composerScope(composer);
    var btns = scope && scope.querySelectorAll ? scope.querySelectorAll('button') : [];
    var rowBox = scope && scope.getBoundingClientRect ? scope.getBoundingClientRect() : null;

    var candidate = null, disabled = false;
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (b === composer || composer.contains(b)) continue;
      if (!isSendish(b, rowBox)) continue;
      var labelled = /send|submit|отправ/i.test(
        (b.getAttribute('aria-label') || '') + ' ' + (b.title || ''));
      if (labelled) {                       // an explicit label wins outright
        return b.disabled ? { el: b, disabled: true } : { el: b, disabled: false };
      }
      candidate = b;
      disabled = !!b.disabled || b.getAttribute('aria-disabled') === 'true';
    }
    if (candidate) return { el: candidate, disabled: disabled };
    return null;
  }

  function pressEnter() {
    var m = global.DoorstepMeasure.measure();
    var el = m.composerEl;
    if (!el) return { ok: false, reason: 'NO_COMPOSER' };
    var mark = userTurnCount();

    /* Prefer a real button. Enter has been seen to empty the editor without
     * submitting anything, and an emptied editor is indistinguishable from a
     * sent message unless a turn appears — which is exactly the trap that made
     * v0.8.2 claim a send that never happened. */
    var btn = sendButton(el);
    if (btn && btn.disabled) {
      // Arena greys out Send while it thinks the message cannot go.
      note('send', { result: 'send button disabled' });
      return { ok: false, reason: 'SEND_DISABLED' };
    }
    if (btn) {
      /* A disabled attribute is not the only way Arena refuses: the Model button
       * carries aria-disabled instead. Check both before trusting a click. */
      if (btn.el.getAttribute && btn.el.getAttribute('aria-disabled') === 'true') {
        note('send', { result: 'send button aria-disabled' });
        return { ok: false, reason: 'SEND_DISABLED' };
      }
      btn.el.click();
      return { ok: true, via: 'button', mark: mark };
    }

    /* KeyboardEvent's constructor IGNORES keyCode and which — it builds the
     * event and leaves both at 0. ProseMirror's handling keys off keyCode (and
     * the deprecated which), so every "Enter" dispatched before this was a
     * keypress of keyCode 0 that nobody listened to. That is why the composer
     * never emptied and the log said 'via: enter'. Define them explicitly. */
    ['keydown', 'keyup'].forEach(function (type) {
      var ev = new KeyboardEvent(type, {
        key: 'Enter', code: 'Enter', key: 'Enter',
        bubbles: true, cancelable: true, composed: true,
        view: window, detail: 0
      });
      try { ev.keyCode = 13; } catch (e) {}
      try { ev.which = 13; } catch (e) {}
      try {
        Object.defineProperty(ev, 'keyCode', { get: function () { return 13; } });
        Object.defineProperty(ev, 'which', { get: function () { return 13; } });
      } catch (e) {}
      el.dispatchEvent(ev);
    });
    return { ok: true, via: 'enter', keyCode: 13, mark: mark };
  }

  /* Empty the editor without leaving our text behind in it. */
  function clearComposer() {
    try {
      var m = global.DoorstepMeasure.measure();
      var el = m.composerEl;
      if (!el) return;
      el.focus();
      var sel = document.getSelection();
      var r = document.createRange();
      r.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(r);
      /* Never execCommand('selectAll') here: that selects the whole PAGE, and
       * the delete that follows would take the transcript with it. The range
       * above already selects only the editor's contents. */
      try { document.execCommand('delete'); } catch (e) {}
      if (!composerEmpty()) {
        try {
          var view = pmView(el);
          if (view && view.dispatch && view.state) {
            view.dispatch(view.state.tr.delete(0, view.state.doc.content.size));
          }
        } catch (e2) {}
      }
    } catch (e) { /* best effort */ }
  }

  /* Is the composer empty? Compare against the text we are checking for, not
   * against "empy" in the abstract.
   *
   * Read from the ProseMirror view when there is one. `innerText` on a
   * contenteditable is not a reliable account of the editor's contents — it is
   * the DOM, and this whole episode is about the DOM and the editor disagreeing. */
  function composerText(el) {
    var view = pmView(el);
    if (view && view.state && view.state.doc) {
      try { return view.state.doc.textBetween(0, view.state.doc.content.size, '\n', ' '); } catch (e) {}
    }
    try { return el.innerText || ''; } catch (e) { return ''; }
  }

  function composerStillHolds(el, text) {
    var got = norm(composerText(el));
    var want = norm(text);
    if (!want) return !!got;
    return got.indexOf(want.slice(0, Math.min(40, want.length))) !== -1;
  }

  function composerEmpty() {
    try {
      var m = global.DoorstepMeasure.measure();
      var el = m.composerEl;
      if (!el) return true;
      return !norm(composerText(el));
    } catch (e) { return true; }
  }

  /* Send, then confirm — asynchronously.
   *
   * v0.7.6 checked the composer on the very next line. Sending is a React round
   * trip; the DOM is not updated yet, so that check could only ever fail (or,
   * worse, pass for the wrong reason). Poll for up to a second. */
  var SEND_VERIFY_MS = 2200;   // was 1200 — shorter than a slow render
  var SEND_VERIFY_STEP = 60;
  var TYPE_SETTLE_MS = 1200;

  /* Did the text actually survive in the editor?
   *
   * v0.8.2 "verified" a send by watching the composer become EMPTY. The user
   * sent the message himself, with extra words typed on. So empty meant
   * "ProseMirror threw the text away", not "the message was sent". Reading an
   * empty box tells you nothing about where the text went.
   *
   * There is exactly one honest proof: a NEW user turn whose text is ours.
   */
  function norm(t) {
    return String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function ourTextIn(turnText, mine) {
    var a = norm(turnText), b = norm(mine);
    if (!b) return false;
    if (a === b) return true;
    if (a.indexOf(b) !== -1) return true;          // user typed around it
    var head = b.slice(0, Math.min(40, b.length));
    return head.length >= 12 && a.indexOf(head) !== -1;
  }

  function matchNewUserTurn(mark, text) {
    if (mark === null || mark === undefined) return null;
    try {
      var turns = document.querySelectorAll('[data-agent-transcript-message]');
      var seen = 0;
      var ours = false;
      for (var i = 0; i < turns.length; i++) {
        var t = turns[i];
        if (!t.querySelector(USER_TURN)) continue;
        seen++;
        if (seen <= mark) continue;                // predates the send
        if (ourTextIn(t.innerText || '', text)) return t;
      }
    } catch (e) {}
    return null;
  }

  /* The editor has to still be holding what we put in it after the page has had
   * time to re-render. If it does not, the text was written behind ProseMirror's
   * back and got discarded — typing "succeeded" and produced nothing. */
  function insertSurvives(el, text, cb) {
    var waited = 0;
    (function check() {
      /* Still there? Keep waiting for the settle window to pass — the point is
       * to catch a LATER re-render discarding it, not to grab it once. */
      if (!composerStillHolds(el, text)) {
        cb({ ok: false, reason: 'TEXT_REJECTED' });
        return;
      }
      waited += SEND_VERIFY_STEP;
      if (waited >= TYPE_SETTLE_MS) { cb({ ok: true, text: composerText(el) }); return; }
      setTimeout(check, SEND_VERIFY_STEP);
    })();
  }

  function sendNow(text, onDone) {
    var m = global.DoorstepMeasure.measure();
    var el = m.composerEl;
    var mark = userTurnCount();

    var typed = typeIntoComposer(text);
    if (!typed.ok) { onDone({ ok: false, reason: typed.reason || 'INSERT_FAILED' }); return; }

    /* Make sure the page kept it before pressing anything. */
    insertSurvives(el, text, function (held) {
      if (!held.ok) {
        note('insert', { via: typed.via, chars: typed.chars, result: held.reason });
        onDone({ ok: false, reason: held.reason });
        return;
      }
      note('insert', { via: typed.via, chars: typed.chars, result: 'held' });

      var heldBefore = composerStillHolds(el, text);
      // Same lookup the click itself uses, so the report describes the button
      // that was pressed rather than a different search's empty answer.
      var clicked = sendButton(el);
      var atPress = clicked ? [{
        label: 'send', box: (function () {
          try { var r = clicked.el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)]; }
          catch (e) { return null; }
        })(),
        disabled: !!clicked.disabled
      }] : [];
      var sent = pressEnter();
      note('press', {
        via: sent.via, heldBefore: heldBefore, pm: lastPm,
        buttons: atPress
      });
      if (!sent.ok) { onDone({ ok: false, reason: sent.reason }); return; }

      /* An unproven send is ambiguous, not wrong: the message very often DID go
       * out and the transcript just updated slower than this window. Treating it
       * as a failure to retry is what produced duplicate sends.
       *
       * So on uncertainty, check whether a turn carrying our text appeared at
       * ANY point before retrying, and give the page longer to show it: 1200 ms
       * was shorter than a single slow render. A long timeout costs nothing when
       * the answer is usually 'it worked'. */
      var waited = 0;
      (function verify() {
        /* A new user turn carrying our text is proof. An empty composer is only
         * reported — it is not accepted as success on its own. */
        var turn = matchNewUserTurn(sent.mark, text);
        if (turn) {
          note('send', { via: sent.via, confirmed: 'user turn', ms: waited });
          onDone({ ok: true, via: sent.via, confirmed: 'turn' });
          return;
        }
        waited += SEND_VERIFY_STEP;
        if (waited >= SEND_VERIFY_MS) {
          /* Last chance before calling it unproven: did a matching turn appear
           * at any point since the press? matchNewUserTurn() counts from the
           * moment of the press, so this is the same question asked once more —
           * and the answer is often yes by now. */
          var late = matchNewUserTurn(sent.mark, text);
          if (late) {
            note('send', { via: sent.via, confirmed: 'user turn', ms: waited, late: true });
            onDone({ ok: true, via: sent.via, confirmed: 'turn' });
            return;
          }
          var empty = composerEmpty();
          note('send', {
            via: sent.via, confirmed: null, emptied: empty, ms: waited,
            result: empty ? 'COMPOSER_CLEARED_UNPROVEN' : 'STILL_IN_COMPOSER'
          });
          onDone({
            ok: false,
            reason: empty ? 'COMPOSER_CLEARED_UNPROVEN' : 'STILL_IN_COMPOSER',
            via: sent.via
          });
          return;
        }
        setTimeout(verify, SEND_VERIFY_STEP);
      })();
    });
  }

  function userTurnCount() {
    try { return document.querySelectorAll(USER_TURN).length; } catch (e) { return 0; }
  }

  function newUserTurnSince(before) {
    if (before === null || before === undefined) return false;
    return userTurnCount() > before;
  }

  /* ---------- public ---------- */

  /* ---------- automation ---------- */

  /* Rule, stated plainly: report a message node when its TEXT CHANGES and then
   * settles. This covers every case that has bitten us:
   *   - a repeating reply in a NEW node  → different node, nothing reported yet
   *   - one node whose text grows       → text changed, then settles, one report
   *   - the same node re-read           → text unchanged, no report
   * The only case it cannot see is one node reused for byte-identical text,
   * which no chat UI does in practice.
   *
   * It also keeps counters, because "it stopped working" is unanswerable from a
   * screenshot unless the extension says what it saw. */
  var reported = new Map();      // node -> text last reported
  var stats = { polls: 0, candidates: 0, reports: 0, lastDesc: '', lastAt: 0 };
  var settle = { node: null, text: '', since: 0, first: 0, changes: 0 };
  var events = [];               // ring buffer of what detection actually saw

  /* One follow-up, sent once, after the next reply lands. This is the smallest
   * possible version of chained prompting: enough to learn whether Agent Mode
   * accepts a message typed for it, without committing to a loop. */
  /* Every field is always present. A missing field used to mean "this shape of
   * queue does not have that field", which is how one control could quietly
   * replace another's state. */
  function newFollow(text, extra) {
    var f = {
      text: String(text || ''), sent: 0, reason: null, tries: 0,
      onDone: null, loop: false, step: 0, max: 1, startedAt: new Date().toISOString().slice(11, 19),
      /* User turns that existed before this queue was armed. Everything from
       * here on is ours or the model's, never history. */
      mark: userTurnCount()
    };
    for (var k in extra || {}) if (extra.hasOwnProperty(k)) f[k] = extra[k];
    return f;
  }

  var follow = newFollow('');
  var lastDesc = '';

  function note(kind, extra) {
    /* Every event records whether the tab was hidden when it happened.
     *
     * Without this the background-tab claim is unfalsifiable after the fact: a
     * reply reported at 14:03:22 says nothing about whether you were looking at
     * it. Reported, not inferred — 'hidden' is the page's own answer, and it is
     * the only thing that turns "seems to work" into evidence. */
    var e = {
      t: new Date().toISOString().slice(11, 19),
      kind: kind,
      vis: hidden() ? 'hidden' : 'visible'
    };
    for (var k in extra) if (extra.hasOwnProperty(k)) e[k] = extra[k];
    events.push(e);
    if (events.length > 30) events.shift();
    /* The panel paints the loop's progress by listening for this, rather than
     * polling the internals from a different file. */
    if (kind === 'loop' || kind === 'follow-up') {
      try {
        window.dispatchEvent(new CustomEvent('doorstep:loop', { detail: e }));
      } catch (err) { /* no events: the panel just stays as it was */ }
    }
  }

  /* Treat every assistant turn currently on screen as already handled. Called
   * when automation starts and whenever the panel is hooked up, so that only
   * replies that arrive afterwards are reported. */
  function baseline() {
    try {
      var turns = document.querySelectorAll('[data-agent-transcript-message]');
      for (var i = 0; i < turns.length; i++) {
        var t = turns[i];
        if (t.querySelector && t.querySelector('[data-user-message-layout]')) continue;
        var txt = cleanTxt(t);
        if (txt) reported.set(t, txt);
      }
      settle.node = null; settle.text = '';
    } catch (e) { /* baseline is best effort */ }
  }

  function cleanTxt(turn) {
    try {
      return global.DoorstepMeasure.stripStatusRows(
        global.DoorstepMeasure.answerText(turn)) || '';
    } catch (e) { return ''; }
  }

  var dismissed = 0;

  function autoTick() {
    if (!armed || !auto) return;
    stats.polls++;

    /* Before anything can return early. A queued send must not be blocked by a
     * missing reply node, a missing composer, or an unrecognised page — all of
     * which used to stop the tick before it reached the queue. */
    if (follow.text) pump();

    /* Arena's feedback card blocks the composer after every reply. Clear it
     * before anything else wants to read or type. Closing it answers nothing —
     * see decisions.md #17. */
    try {
      var d = global.DoorstepMeasure.dismissFeedback();
      if (d && d.found) {
        dismissed++;
        if (d.closed) note('feedback', { result: 'closed', via: d.via });
      }
    } catch (e) { /* the card is not worth a crash */ }

    /* A loop that has run out of queued text is finished — announce it even if
     * the last report arrived before the final send was verified. Without this,
     * the last round ends silently and 'Loop: 3' looks like it did nothing. */
    if (follow.loop && !follow.text && follow.step >= follow.max) {
      follow.loop = false;
      note('loop', { result: 'done', sent: follow.sent, of: follow.max });
    }

    var m = global.DoorstepMeasure.measure();
    var found = global.DoorstepMeasure.findLastReply(m.composerEl);
    if (!found) return;

    stats.candidates++;
    stats.lastDesc = found.desc;

    // Log only when the candidate itself changes: keeps the buffer readable.
    if (found.desc !== lastDesc) {
      lastDesc = found.desc;
      note('candidate', { desc: found.desc, chars: found.chars, role: found.role });
    }

    var node = found.el;
    var text = found.text;

    // New text → restart the QUIET clock. Keep a separate FIRST-SEEN clock:
    // a streamed answer changes every few hundred ms, so measuring age from
    // the last change only ever produced ~750 ms and blocked every reply.
    if (settle.node !== node || settle.text !== text) {
      // RESTART first only when the message NODE changes. Text inside one node
      // changes with every streamed chunk — treating that as "new" is exactly
      // the bug that reset the age clock and blocked every reply.
      if (settle.node !== node) settle.changes = 0;   // a different message
      if (settle.node !== node || !settle.first) settle.first = Date.now();
      settle.node = node;
      settle.text = text;
      settle.since = Date.now();
      settle.changes++;
      return;
    }

    // Unchanged text, still within the quiet window → keep waiting.
    if (Date.now() - settle.since < QUIET_MS) return;
    if (!text) return;

    // Settled. Report only if this node's text is new to us.
    if (reported.get(node) === text) return;

    /* A real answer STREAMS: we watch its text grow. Text that was already
     * complete the first time we saw it is a prompt, a reasoning flash, or a
     * message that predates the arm.
     *
     * The signal is therefore "did we ever see it change", not "how old is it".
     * Age was tried (v0.6.6) and it is the wrong question: a 488-character
     * answer that streamed for 1.9 s was rejected for missing a 2 s floor by
     * 59 ms, while a prompt that sat there for a minute would have passed. */
    /* On a structured transcript the turn is authoritative: a new message has
     * its own element with its own id, so "we watched it grow" is not needed.
     * A 50-character answer can render in one frame and is still an answer.
     * The growth rule stays for the fallback path only. */
    var structured = (found.role === 'assistant' && /^turn#/.test(found.desc || ''));
    if (!structured && settle.changes < 2) {
      reported.set(node, text);
      note('skip', { why: 'was already finished when seen', chars: text.length });
      return;
    }

    // Never report the text that is sitting in the composer: that is the
    // user's own words on their way back into the chat.
    try {
      var box = m.composerEl && (m.composerEl.innerText || '').trim();
      if (box && box.replace(/\s+/g, '') === text.replace(/\s+/g, '')) {
        note('skip', { why: 'matches composer', chars: text.length });
        return;
      }
    } catch (e) { /* composer unavailable: report anyway */ }

    reported.set(node, text);
    note('report', { chars: text.length, starts: text.slice(0, 40) });
    stats.reports++;
    stats.lastAt = Date.now();

    // Keep the map from growing without bound across a long session.
    if (reported.size > 40) {
      var oldest = reported.keys().next().value;
      reported.delete(oldest);
    }

    if (onReply) onReply({ ok: true, text: text, chars: text.length, auto: true });

    /* Deliberately NOT "if (follow.text) attemptFollowUp()" here. The queue is
     * pumped from the top of the tick instead, so a queued send does not depend
     * on a reply arriving — the failure mode that stalled this loop. */
  }

  /* Try to send the queued follow-up. The composer can be missing — Arena's
   * feedback card removes it — so this retries for a while instead of failing
   * on the first tick, and gives up with a reason rather than silently. */
  var sending = false;
  var lastPm = null;          // was ProseMirror reachable on the last insert?

  /* A retry has to be driven by something that keeps happening.
   *
   * attemptFollowUp() was only ever called from autoTick *after a new reply was
   * reported*. So a send that failed left its queue waiting for a reply that
   * could only arrive if the send had worked. Reported from the live page: one
   * unproven send at 06:19:01, the reply it was supposed to deliver arrived at
   * 06:19:06 and was read, and nothing happened for the next 40 seconds.
   *
   * The comment said "the next tick retries". The next tick did reach
   * attemptFollowUp() only when a report happened, and no report happens twice
   * for the same message, so in practice a failed send waited forever.
   *
   * A retry gap also matters on its own: retrying instantly puts the same text
   * back into the same editor within milliseconds, which is how you get the
   * duplicate turns this session already produced. So: driven by the tick,
   * spaced out, and capped. */
  var RETRY_GAP_MS = 3000;
  var _lastAttemptAt = 0;

  /* Called on every tick, whatever else happened. Cheap when idle. */
  function pump() {
    if (!follow.text) return;
    if (sending) return;
    if (Date.now() - _lastAttemptAt < RETRY_GAP_MS) return;
    _lastAttemptAt = Date.now();
    attemptFollowUp();
  }

  /* A delivery is a delivery whether we watched it land or found it later.
   * Every path that concludes "our text is in the transcript" comes here, so the
   * round bookkeeping cannot be duplicated in two places and drift. */
  function confirmedSent(text, via) {
    follow.text = null;                   // one shot: never resend
    follow.sent++;
    /* The mark has to move with every delivery.
     *
     * It is set when the queue is armed and means "nothing this early is ours".
     * Leaving it there after a round means the NEXT round's duplicate check finds
     * our own previous message and concludes it was already delivered — so the
     * loop increments its counter without sending anything.
     *
     * Observed live at 0.9.2: one real send at 06:26:28, then rounds 2 and 3 both
     * logged "already delivered" against that same turn, six seconds apart, and
     * the loop finished claiming sent: 3. The transcript holds one loop-test
     * message. A guard against double-sending had become a guard against sending
     * at all. */
    follow.mark = userTurnCount();
    follow.reason = 'SENT';
    note('follow-up', { result: 'SENT', via: via, chars: text.length });
    if (follow.loop) {
      follow.step++;
      if (follow.step < follow.max) {
        follow.text = text;
        follow.tries = 0;
        note('loop', { result: 'waiting', step: follow.step + 1, of: follow.max, sent: follow.sent });
      } else {
        follow.loop = false;
        note('loop', { result: 'done', sent: follow.sent });
      }
    }
    if (follow.onDone) follow.onDone({ ok: true, reason: 'SENT', via: via });
  }

  function attemptFollowUp() {
    var text = follow.text;
    if (!text) return;
    if (sending) return;                  // a send is still being verified

    /* Before sending again, ask whether a previous attempt already landed.
     *
     * This is the duplicate-turn guard. A send reported as unproven may have
     * arrived anyway, one render later — and the trace from the live page shows
     * exactly that shape. Sending again would then produce a second identical
     * user turn, which the model reads as the same instruction twice. */
    if (matchNewUserTurn(follow.mark, text)) {
      note('follow-up', { result: 'sent', via: 'turn seen later', chars: text.length });
      confirmedSent(text, 'turn seen later');
      return;
    }

    var m = global.DoorstepMeasure.measure();
    if (!m.composerEl) {
      follow.tries++;
      follow.reason = 'WAITING_FOR_COMPOSER';
      if (follow.tries > 40) {            // ~40s at the poll interval
        follow.text = null;
        follow.reason = 'NO_COMPOSER';
        note('follow-up', { result: 'gave up: no composer' });
        if (follow.onDone) follow.onDone({ ok: false, reason: 'NO_COMPOSER' });
      }
      return;
    }

    sending = true;
    sendNow(text, function (res) {
      sending = false;

      /* Arena's feedback card can disable Send, or the send can bounce because
       * the editor is not ready. Either way the message is still in the
       * composer, so requeue it and try again instead of losing it. */
      var retryable = res.reason === 'SEND_DISABLED' ||
                      res.reason === 'STILL_IN_COMPOSER' ||
                      res.reason === 'COMPOSER_CLEARED_UNPROVEN' ||
                      res.reason === 'TEXT_REJECTED';
      if (!res.ok && retryable) {
        clearComposer();
        follow.tries++;
        follow.reason = 'WAITING_TO_SEND';
        if (follow.tries < 30) {
          note('follow-up', { result: 'retrying', reason: res.reason, tries: follow.tries });
          if (follow.onDone) follow.onDone({ ok: false, reason: 'WAITING_TO_SEND', retrying: true });
          return;                          // still queued; the next tick retries
        }
        note('follow-up', { result: 'gave up', reason: res.reason });
        follow.text = null;
        follow.reason = 'GAVE_UP_' + res.reason;
        if (follow.onDone) follow.onDone({ ok: false, reason: follow.reason });
        return;
      }

      if (res.ok) { confirmedSent(text, res.via); return; }
      follow.text = null;                 // one shot: never resend
      follow.reason = res.reason || 'SEND_FAILED';
      note('follow-up', { result: follow.reason, via: res.via, chars: text.length });
      log('follow-up', follow.reason, 'via', res.via);
      if (follow.onDone) follow.onDone({ ok: res.ok, reason: follow.reason, via: res.via });
    });
  }

  /* Detection must not depend on a timer.
   *
   * Chrome throttles setInterval in background tabs — 150 ms becomes 1 s, and in
   * a heavily throttled tab it can be as good as stopped. A chat answer that
   * lands while you are in another window would then sit unread for minutes, and
   * if the loop is waiting on it, the chain simply halts. It looks perfectly
   * healthy while you are watching, which is the worst kind of bug.
   *
   * A MutationObserver is not throttled the same way: it fires when the DOM
   * changes, regardless of focus. Polling stays as a slow safety net for changes
   * an observer cannot see (visibility, layout, attributes we do not watch).
   */
  var POLL_MS_HIDDEN = 1500;   // slower net when the tab is in the background
  var observer = null;
  var tickQueued = false;

  function hidden() {
    try { return document.visibilityState === 'hidden'; } catch (e) { return false; }
  }

  /* One tick at most per frame-ish window, however many mutations arrive. */
  function queueTick() {
    if (tickQueued) return;
    tickQueued = true;
    setTimeout(function () {
      tickQueued = false;
      try { autoTick(); } catch (e) { /* one bad tick must not kill the observer */ }
    }, 60);
  }

  function startObserver() {
    if (observer) return;
    var root = document.querySelector('[role="log"]') ||
               document.querySelector('[data-perf-target="transcript"]') ||
               document.body;
    try {
      observer = new MutationObserver(queueTick);
      observer.observe(root, {
        childList: true, subtree: true, characterData: true
      });
    } catch (e) { observer = null; }
  }

  function stopObserver() {
    if (!observer) return;
    try { observer.disconnect(); } catch (e) {}
    observer = null;
  }

  /* Returning to the tab: tick immediately, and re-arm the timer at the speed a
   * visible tab actually gets. Nothing should have to wait for the next poll. */
  function onVisibility() {
    if (!auto) return;
    /* Retune before deciding anything: startAuto() picks its interval from the
     * visibility at the moment it ran, so a page that loaded in a background tab
     * would otherwise keep the slow net for the rest of the session. */
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = setInterval(autoTick, hidden() ? POLL_MS_HIDDEN : POLL_MS);
    }
    if (hidden()) { note('visibility', { result: 'hidden' }); return; }
    note('visibility', { result: 'visible' });
    queueTick();
  }

  function startAuto() {
    if (autoTimer) return;
    startObserver();
    autoTimer = setInterval(autoTick, hidden() ? POLL_MS_HIDDEN : POLL_MS);
  }

  function stopAuto() {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
    stopObserver();
  }

  try {
    document.addEventListener('visibilitychange', onVisibility);
  } catch (e) { /* no document: nothing to observe */ }

  global.DoorstepChat = {
    setAuto: function (on) {
      auto = !!on;
      if (auto) { baseline(); startAuto(); } else stopAuto();
      return auto;
    },
    isAuto: function () { return auto; },
    onReply: function (fn) { onReply = fn; },
    /* Forget the current reply, so auto mode will consider it again.
       Needed because "last handled" would otherwise silence a re-read. */
    baseline: function () { baseline(); return reported.size; },
    /* Queue exactly one follow-up to be typed and sent after the next reply. */
    followOnce: function (text, onDone) {
      /* Refuse to replace a running loop. Reported: 'Follow-up: one' was pressed
       * a few seconds after 'Loop: 3', which silently overwrote the loop with a
       * single-shot follow-up. The user saw one send and reasonably blamed the
       * loop. Two controls, one piece of state — whichever wins must say so. */
      if (follow.loop && (follow.text || follow.step < follow.max)) {
        note('follow-up', { result: 'refused', reason: 'loop is running' });
        return {
          queued: false, refused: 'LOOP_RUNNING',
          loop: true, step: follow.step, of: follow.max
        };
      }
      follow = newFollow(text, { onDone: onDone || null });
      note('follow-up', { result: 'queued', chars: follow.text.length });
      return { queued: true, chars: follow.text.length };
    },
    cancelFollowUp: function () {
      follow.text = null; follow.loop = false; follow.reason = 'CANCELLED';
      return true;
    },
    /* Chain-prompting: send `text` after every reply, up to `steps` times.
     *
     * Only possible now because a send is verified. Before v0.8.2 the adapter
     * could not tell a sent message from a typed one, so a loop would have
     * counted its own retries as rounds.
     *
     * Each round is: a NEW reply arrives (not ours), then we send once. The
     * reply that follows our send is what ends the round — so the loop cannot
     * spin on the same message, and cannot outrun the model.
     */
    followLoop: function (text, steps) {
      var n = Math.max(1, Math.min(20, Number(steps) || 5));
      if (follow.loop && (follow.text || follow.step < follow.max)) {
        note('loop', { result: 'refused', reason: 'already running' });
        return { loop: true, refused: 'ALREADY_RUNNING', step: follow.step, of: follow.max };
      }
      follow = newFollow(text, { loop: true, max: n });
      follow.loopText = text;      // kept after the queue empties, for the trace
      note('loop', { result: 'armed', steps: n, chars: follow.text.length });
      return { loop: true, steps: n };
    },
    followUp: function () {
      return {
        queued: !!follow.text, sent: follow.sent, reason: follow.reason, tries: follow.tries,
        loop: follow.loop, step: follow.step, of: follow.max
      };
    },
    canType: function () {
      try {
        return !!(global.DoorstepMeasure.measure().composerEl);
      } catch (e) { return false; }
    },
    reset: function () {
      reported.clear(); settle.node = null; settle.text = '';
      return true;
    },
    stats: function () {
      return {
        armed: armed, auto: auto, polls: stats.polls,
        candidates: stats.candidates, reports: stats.reports,
        lastDesc: stats.lastDesc,
        sinceLastReport: stats.lastAt ? Math.round((Date.now() - stats.lastAt) / 1000) : null,
        settleFor: settle.since ? Math.round((Date.now() - settle.since)) : null,
      seenChanges: settle.changes,
      cardsClosed: dismissed,
      observing: !!observer,
      visibility: hidden() ? 'hidden' : 'visible'
      };
    },
    /* Arming must not report history. Everything already on screen when the
     * switch is flipped is pre-existing: mark it seen and start from now.
     * Reported: the 1175-character reply from before arming was handed on the
     * instant the switch was flipped. */
    arm: function () {
      armed = true;
      baseline();
      note('armed', { baseline: reported.size });
      log('armed; ignoring', reported.size, 'existing messages');
      return true;
    },
    disarm: function () {
      armed = false;
      if (timer) clearInterval(timer);
      watching = false;
      stopAuto();
      return true;
    },
    isArmed: function () { return armed; },
    events: function () { return events.slice(); },
    /* One call, one line, enough for someone else to judge: what happened, in
     * what order, and whether the tab was hidden at the time. `hidden` is a
     * count, so a trace with hidden > 0 is positive evidence that work continued
     * while the window was elsewhere. */
    trace: function () {
      var ev = events.slice();
      /* Cross-check, because the counter can be wrong.
       *
       * 'sent' is our own bookkeeping. The transcript is the record. When the
       * duplicate guard was broken they disagreed — sent: 3 against one message
       * on screen — and the only reason it was caught is that a human read both.
       * Any trace with turnsInTranscript below follow.sent is a contradiction. */
      var turnsInTranscript = 0;
      try {
        var turns = document.querySelectorAll(USER_TURN);
        var mine = follow.loopText || null;
        if (mine) {
          for (var i = 0; i < turns.length; i++) {
            if (ourTextIn(turns[i].innerText || '', mine)) turnsInTranscript++;
          }
        }
      } catch (e) {}
      var hid = 0;
      for (var i = 0; i < ev.length; i++) if (ev[i].vis === 'hidden') hid++;
      return {
        now: new Date().toISOString().slice(11, 19),
        visibility: hidden() ? 'hidden' : 'visible',
        observing: !!observer,
        hiddenEvents: hid,
        ofEvents: ev.length,
        turnsInTranscript: turnsInTranscript,
        follow: {
          queued: !!follow.text, loop: follow.loop, step: follow.step,
          of: follow.max, sent: follow.sent, reason: follow.reason
        },
        events: ev
      };
    },
    tracking: function () {
      return { candidates: stats.candidates, reports: stats.reports, desc: stats.lastDesc };
    },

    readLast: function () {
      var t = lastReplyText();
      return t === null
        ? { ok: false, reason: 'NO_REPLY_FOUND' }
        : { ok: true, chars: t.length, preview: t.slice(0, 120) };
    },

    waitForReply: waitForReply,
    type: function (text) {
      if (!this.canType()) return { ok: false, reason: 'NO_COMPOSER' };
      return typeIntoComposer(text);
    },
    /* Async now: the callback decides whether it actually sent. Kept for the
     * probe/debug path; the follow-up uses sendNow directly. */
    send: function (text, onDone) { sendNow(text, onDone || function () {}); },
    sendButton: function () {
      var m = global.DoorstepMeasure.measure();
      if (!m.composerEl) return null;
      var b = sendButton(m.composerEl);
      return b ? { found: true, disabled: b.disabled } : { found: false };
    },

    /* Diagnostic: what the adapter can see, without touching anything. */
    probe: function () {
      var m = global.DoorstepMeasure.measure();
      return {
        armed: armed,
        composer: m.composerInfo,
        lastReply: m.lastReply,
        replyText: (lastReplyText() || '').slice(0, 200)
      };
    }
  };
})(window);
