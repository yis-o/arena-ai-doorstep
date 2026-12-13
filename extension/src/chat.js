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

  var QUIET_MS = 700;        // text must be stable this long to count as finished
  var POLL_MS = 150;
  var HARD_MS = 90000;       // give up rather than wait forever

  var armed = false;
  var watching = false;
  var auto = false;          // run on every completed reply, without a click
  var autoTimer = null;
  var lastHandled = '';      // signature of the message we last acted on
  var lastId = null;         // the DOM node itself, when we have it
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
  function typeIntoComposer(text) {
    var m = global.DoorstepMeasure.measure();
    var el = m.composerEl;
    if (!el) return { ok: false, reason: 'NO_COMPOSER' };

    try { el.focus(); } catch (e) {}

    // Selection must be inside the editor or insertion lands nowhere.
    var sel = document.getSelection();
    if (sel && (sel.rangeCount === 0 || !el.contains(sel.anchorNode))) {
      var r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }

    // 1 — execCommand
    var used = 'execCommand';
    var ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch (e) { ok = false; }

    // 2 — beforeinput + input
    if (!ok) {
      used = 'beforeinput';
      try {
        var before = new InputEvent('beforeinput', {
          inputType: 'insertText', data: text, bubbles: true, cancelable: true
        });
        el.dispatchEvent(before);
        el.dispatchEvent(new InputEvent('input', {
          inputType: 'insertText', data: text, bubbles: true
        }));
        ok = (el.innerText || '').length > 0;
      } catch (e) { ok = false; }
    }

    // 3 — synthetic keys
    if (!ok) {
      used = 'keys';
      for (var i = 0; i < text.length; i++) {
        var ch = text[i];
        var code = ch.charCodeAt(0);
        el.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true }));
        el.dispatchEvent(new KeyboardEvent('keypress', { key: ch, charCode: code, keyCode: code, bubbles: true }));
        el.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
      }
      ok = (el.innerText || '').length > 0;
    }

    if (!ok) return { ok: false, reason: 'INSERT_FAILED', tried: used };

    return {
      ok: true,
      via: used,
      chars: (el.innerText || '').length,
      preview: (el.innerText || '').trim().slice(0, 80)
    };
  }

  function pressEnter() {
    var m = global.DoorstepMeasure.measure();
    var el = m.composerEl;
    if (!el) return false;
    var opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
    el.dispatchEvent(new KeyboardEvent('keydown', opts));
    el.dispatchEvent(new KeyboardEvent('keyup', opts));
    return true;
  }

  /* ---------- public ---------- */

  /* ---------- automation ---------- */

  /* Poll for a *new* assistant reply while armed and in auto mode. When one
   * settles, hand it to whoever registered onReply — once. Nothing loops on
   * itself: the callback decides what, if anything, to do. */
  function startAuto() {
    if (autoTimer) return;
    var stable = '', since = Date.now(), lastText = '';

    autoTimer = setInterval(function () {
      if (!armed || !auto) return;
      var found = global.DoorstepMeasure.findLastReply(
        global.DoorstepMeasure.measure().composerEl);
      if (!found) return;

      /* Dedupe on the MESSAGE, not its words.
       * Keying on text meant an agent that answers "Lorem ipsum" twice was
       * caught once and then ignored forever. */
      var sameNode = found.el === lastId;
      var sig = found.text + '\u0000' + (found.role || '');
      var text = found.text;

      if (!sameNode) {
        // A different message element: it is new even if the words repeat.
        lastId = found.el;
        lastText = text;
        since = Date.now();
        lastHandled = sig;
        if (onReply) onReply({ ok: true, text: text, chars: text.length, auto: true, fresh: true });
        return;
      }

      // Same node still growing: wait for it to settle, then report once more.
      if (text !== lastText) {
        lastText = text;
        since = Date.now();
        return;
      }
      if (sig === lastHandled) return;
      if (Date.now() - since < QUIET_MS) return;

      lastHandled = sig;
      if (onReply) onReply({ ok: true, text: text, chars: text.length, auto: true });
    }, POLL_MS);
  }

  function stopAuto() {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
  }

  global.DoorstepChat = {
    setAuto: function (on) {
      auto = !!on;
      if (auto) startAuto(); else stopAuto();
      return auto;
    },
    isAuto: function () { return auto; },
    onReply: function (fn) { onReply = fn; },
    /* Forget the current reply, so auto mode will consider it again.
       Needed because "last handled" would otherwise silence a re-read. */
    reset: function () { lastHandled = ''; lastId = null; lastText = ''; return true; },
    arm: function () { armed = true; log('armed'); return true; },
    disarm: function () {
      armed = false;
      if (timer) clearInterval(timer);
      watching = false;
      stopAuto();
      return true;
    },
    isArmed: function () { return armed; },
    tracking: function () { return { sameNode: !!lastId, signature: lastHandled.slice(0, 40) }; },

    readLast: function () {
      var t = lastReplyText();
      return t === null
        ? { ok: false, reason: 'NO_REPLY_FOUND' }
        : { ok: true, chars: t.length, preview: t.slice(0, 120) };
    },

    waitForReply: waitForReply,
    type: typeIntoComposer,
    send: function (text) {
      var r = typeIntoComposer(text);
      if (!r.ok) return r;
      var sent = pressEnter();
      return { ok: sent, typed: r.chars, via: r.via, note: sent ? 'enter dispatched' : 'ENTER_FAILED' };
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
