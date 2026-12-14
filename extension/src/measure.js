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

  /* Everything identifying an element, lowercased into one string. */
  function namesOf(el) {
    return [
      el.className && String(el.className),
      el.id || '',
      el.getAttribute('data-testid') || '',
      el.getAttribute('aria-label') || '',
      el.getAttribute('role') || ''
    ].join(' ').toLowerCase();
  }

  /* How much an element looks like the top bar. Positive means "header".
   * Exposed for tests, and used to reject impostors like drag handles. */
  function headerScore(el, r, viewportWidth) {
    var n = namesOf(el);
    var score = 0;
    if (/header|topbar|top-bar|toolbar|titlebar|title-bar|nav/.test(n)) score += 10;
    if (/drag|handle|resize|splitter|grip|separator/.test(n)) score -= 12;
    if (r.width >= viewportWidth * 0.9) score += 3;
    if (r.height > 32 && r.height < 74) score += 2;
    return score;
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

      var score = headerScore(el, r, window.innerWidth);
      if (score <= 0) continue;                       // impostor: skip
      if (!best || score > best.score ||
          (score === best.score && r.height < best.h)) {
        best = { el: el, h: Math.round(r.height), score: score };
      }
    }
    return best;
  }

  /* ------------------------------------------------------------------ *
   * Finding the assistant's last message — and NOT the user's.
   *
   * Reported bug: the reader picked up the user's own prompt. Two signals
   * separate them reliably enough without hard-coding Arena's classes:
   *   - assistant output is rendered markdown (`.prose`, `[class*=markdown]`)
   *   - user messages are right-aligned bubbles, assistant text is not
   * plus explicit role attributes when the page provides them.
   * ------------------------------------------------------------------ */

  /* Elements that are page chrome rather than conversation content:
   * feedback prompts ("was this helpful?"), live status regions, tool chips. */
  function isChrome(el) {
    var node = el, depth = 0;
    while (node && node !== document.body && depth < 5) {
      var role = node.getAttribute && (node.getAttribute('role') || '');
      if (/status|alert|toolbar|menu|dialog|listbox/i.test(role)) return true;
      if (node.getAttribute && node.getAttribute('aria-live')) return true;
      var cls = String((node.className && node.className.baseVal !== undefined
        ? node.className.baseVal : node.className) || '').toLowerCase();
      if (/feedback|rating|thumbs|vote|rate-|rating|thinking|reasoning|thought|trajectory|activity|tool-call|attachment|file-chip|not-prose/.test(cls)) return true;
      node = node.parentElement; depth++;
    }
    return false;
  }

  /* Transient rows: "Thought for 1 second", "Ran commands 1", and the
   * reasoning text that unfolds from them. They look exactly like replies
   * (same prose classes) and they appear *before* the reply, so a
   * last-one-wins rule walks through them on the way to the answer.
   * Reported from a real session: 5 of 6 reports were these. */
  function isTransient(el) {
    var node = el, depth = 0;
    var own = (el.innerText || '').trim();
    if (/^(thought for|thinking|ran commands?|running commands?)\b/i.test(own)) return true;
    while (node && node !== document.body && depth < 6) {
      var cls = String((node.className && node.className.baseVal !== undefined
        ? node.className.baseVal : node.className) || '').toLowerCase();
      if (/thought|reasoning|thinking|trajectory|activity|step-|accordion|collapsible/.test(cls)) return true;
      if (node.tagName === 'DETAILS') return true;
      node = node.parentElement; depth++;
    }
    return false;
  }

  /* A filled rounded box is the user's message. The assistant's reply is text
   * on the page background. This is the only signal that separated them in the
   * reported session, where both rendered with the same prose classes. */
  function fillOf(el) {
    var node = el, depth = 0;
    while (node && node !== document.documentElement && depth < 5) {
      var bg = '';
      try { bg = getComputedStyle(node).backgroundColor || ''; } catch (e) { bg = ''; }
      if (bg && !/rgba\(\s*0,\s*0,\s*0,\s*0\)|transparent/i.test(bg)) {
        return { el: node, bg: bg };
      }
      node = node.parentElement; depth++;
    }
    return null;
  }

  function rgbOf(css) {
    var m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(String(css || ''));
    return m ? [+m[1], +m[2], +m[3]] : null;
  }

  /* Reasoning text is drawn dimmer than the answer. In the reported page the
   * two had IDENTICAL classes (prose + prose-pre:bg-transparent), so no class
   * rule can ever separate them — but the answer was full-strength text and
   * the thinking was faded. Compare against the page's own body colour rather
   * than a guessed number, and only when it is unambiguous. */
  function isFaded(el) {
    try {
      /* Compare against the TEXT colour the page uses, not the body colour.
       * In the reported session body colour was rgb(244,240,235) while the
       * reply's own prose used rgb(224,221,215) — only 0.96 of body, so
       * nothing ever cleared a 0.78 threshold and every reasoning row was
       * accepted as an answer. Anchoring to body was the bug. */
      var base = null;
      try {
        if (global.DoorstepTheme && global.DoorstepTheme.palette) {
          base = rgbOf(global.DoorstepTheme.palette().text);
        }
      } catch (e) { base = null; }
      if (!base) base = rgbOf(getComputedStyle(document.body).color);

      var own = rgbOf(getComputedStyle(el).color);
      if (!base || !own) return false;

      var lumBase = 0.2126 * base[0] + 0.7152 * base[1] + 0.0722 * base[2];
      var lumOwn = 0.2126 * own[0] + 0.7152 * own[1] + 0.0722 * own[2];
      if (lumBase < 30) return false;                 // page colour is unusable

      /* Reasoning is drawn clearly faded — 0.65–0.80 of the text colour in the
       * sessions seen so far. 0.86 sits above the reply (0.96) and below it. */
      return (lumOwn / lumBase) < 0.86;
    } catch (e) { return false; }
  }

  /* A filename or single token with no sentence structure is almost always an
   * attachment label rather than a reply. Prefer real prose when we have it. */
  function looksLikeLabel(text) {
    var t = text.trim();
    if (t.length > 60) return false;
    if (/\s/.test(t)) return false;                       // no spaces = one token
    return /\.(md|txt|png|jpe?g|gif|webp|json|csv|pdf|zip|js|ts|tsx|py)$/i.test(t);
  }

  function roleOf(el) {
    var node = el, depth = 0;
    while (node && node !== document.body && depth < 6) {
      var role = node.getAttribute && (node.getAttribute('data-message-author-role') ||
                                       node.getAttribute('data-role') ||
                                       node.getAttribute('data-author'));
      if (role) return String(role).toLowerCase();
      var cls = String((node.className && node.className.baseVal !== undefined
        ? node.className.baseVal : node.className) || '').toLowerCase();
      if (/\b(user|human|you)\b/.test(cls)) return 'user';
      if (/\b(exit|gate|tool-call|toolcall|tool_)\b/.test(cls)) return 'exit';
      if (/\bnot-prose\b/.test(cls)) return 'user';
      if (/\b(assistant|agent|bot|ai)\b/.test(cls)) return 'assistant';
      node = node.parentElement; depth++;
    }
    return null;
  }

  /* Score an element as a candidate assistant message. */
  function replyScore(el, role) {
    var cls = String((el.className && el.className.baseVal !== undefined
      ? el.className.baseVal : el.className) || '');
    var score = 0;

    if (role === 'assistant') score += 20;
    if (role === 'user') score -= 30;
    if (role === 'exit') score -= 100;         // an action card, never a reply

    // `not-prose` is the page saying "this is not rendered content" — every
    // user prompt in the reported session carried it.
    if (/\bnot-prose\b/i.test(cls)) score -= 20;

    if (isChrome(el)) score -= 25;
    if (isTransient(el)) score -= 60;          // thinking rows, run rows
    if (el.__dzBubble) score -= 40;            // a chat bubble = the user's
    if (el.__dzFaded) score -= 60;             // dim text = reasoning, not the answer
    var own = (el.innerText || '').trim();
    if (looksLikeLabel(own)) score -= 20;
    if (own.length > 80) score += 5;             // real replies are longer than chips

    if (/\bprose\b|markdown/i.test(cls)) score += 10;
    if (/\b(user|human|bubble|outgoing|sent)\b/i.test(cls)) score -= 15;

    // Right-aligned = the user's own message in a chat UI.
    var r = el.getBoundingClientRect();
    var parent = el.parentElement ? el.parentElement.getBoundingClientRect() : null;
    if (parent && parent.width > 120) {
      var rightGap = parent.right - r.right;
      var leftGap = r.left - parent.left;
      if (rightGap < leftGap * 0.4 && rightGap < 40) score -= 12;  // hugging the right edge
      if (leftGap < 40 && rightGap > parent.width * 0.25) score += 4; // ordinary left column
    }

    return score;
  }


  /* ---------- structured path (Arena, v0.7.0) ----------
   *
   * The transcript has real handles, confirmed from a live report:
   *
   *   <div id="chat-message-UUID" data-agent-transcript-message="true"
   *        data-chat-message-id="UUID">        <- one turn
   *     <div data-user-message-layout="true">   <- present ONLY on the user's turn
   *     <div data-state="closed">               <- Radix accordion = reasoning/tool rows
   *
   * Everything below is a fallback for a page that does not have these. On
   * Arena it is not used, and the scoring heuristics stop mattering.
   */

  var TURN = '[data-agent-transcript-message]';
  var USER_TURN = '[data-user-message-layout]';
  var ACCORDION = '[data-state]';

  /* Read a turn's text, skipping accordion subtrees (reasoning, tool rows).
   * Deliberately not innerText: this must not depend on layout or on the
   * element being attached, and it has to be testable outside a browser. */
  /* UI never renders the answer inside a <button>. Status rows — "Thought for
   * 2 seconds", "Ran commands 1", "Searching the web", whatever a future
   * release renames them to — are all buttons or accordion headers. Skipping
   * those STRUCTURALLY is what makes this robust; matching their wording is
   * only a second net, because wording changes and translations change it. */
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, SVG: 1, BUTTON: 1 };

  function textOf(node, skipChrome) {
    if (node.nodeType === 3) return node.nodeValue || '';
    if (node.nodeType !== 1) return '';
    var tag = node.tagName;
    if (SKIP_TAGS[tag]) return '';
    if (skipChrome && node.hasAttribute) {
      if (node.hasAttribute('data-state')) return '';            // accordions
      if (node.hasAttribute('data-user-message-action')) return '';  // copy buttons
      if (node.hasAttribute('data-slot')) return '';             // tooltip triggers
      if (node.getAttribute('role') === 'status') return '';
      if (node.getAttribute('aria-hidden') === 'true') return '';
    }
    var inner = '';
    for (var i = 0; i < node.childNodes.length; i++) {
      inner += textOf(node.childNodes[i], skipChrome);
    }
    return /^(P|DIV|LI|BR|PRE|H[1-6]|BLOCKQUOTE|TR)$/.test(tag) ? '\n' + inner + '\n' : inner;
  }

  /* Agent Mode writes SEVERAL transcript messages per answer: one per step.
   * The intermediate ones contain only status rows — "Thought for 2 seconds",
   * "Ran commands 1", "Searching the web" — and they are separate turns, so
   * "the last turn" is sometimes a step rather than an answer.
   *
   * Reported: 4 of 7 reports were these rows, and the real 2725-character
   * answer arrived with "Searched the web" glued to the front of it.
   *
   * SECOND NET ONLY. The primary defence is structural (buttons and
   * accordions are skipped in textOf/answerText), because this list will
   * drift: Arena will rename or translate these, and a word list cannot
   * follow. Keep it small and treat every addition as a symptom, not a fix.
   */
  var STATUS_LINE = /^(thought for (?:\d+|a|an) seconds?|thinking(?:\.\.\.)?|ran commands?|running commands?|searching the web|searched the web|opened? (?:file|page)|read (?:file|page)|wrote (?:file|page)|saved (?:file|page)|used? (?:the )?tool:.*|tool call)$/i;

  function stripStatusRows(text) {
    var lines = String(text || '').split('\n');
    var out = [];
    var afterRan = false;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) { afterRan = false; if (out.length) out.push(''); continue; }
      if (STATUS_LINE.test(line)) { afterRan = /^ran commands?/i.test(line); continue; }
      // "Ran commands" is followed by its count on the next line.
      if (afterRan && /^\d{1,3}$/.test(line)) { afterRan = false; continue; }
      afterRan = false;
      out.push(line);
    }
    return cleanText(out.join('\n'));
  }

  function cleanText(raw) {
    return String(raw || '')
      .replace(/\r/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /* The newest assistant turn on an Arena transcript, or null. */
  function findTurn() {
    var turns = document.querySelectorAll(TURN);
    if (!turns.length) return null;
    for (var i = turns.length - 1; i >= 0; i--) {
      var t = turns[i];
      // A turn carrying the user's own layout is the user's turn, not the reply.
      if (t.querySelector && t.querySelector(USER_TURN)) continue;
      if (!visible(t)) continue;
      return t;
    }
    return null;
  }

  /* The answer lives in prose containers. Reasoning prose is inside an
   * accordion and is already skipped; status labels are inside buttons and are
   * skipped too. Taking the outermost surviving prose blocks — rather than the
   * whole turn's text — means a rename or a new status row cannot leak in. */
  function answerText(turn) {
    var blocks = turn.querySelectorAll ? turn.querySelectorAll('.prose, [class*="prose"], [data-code-block]') : [];
    if (!blocks.length) return textOf(turn, true);       // fallback: whole turn

    var usable = [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      var blocked = false, p = b;
      while (p && p !== turn) {
        if (p.hasAttribute && (p.hasAttribute('data-state') ||
            p.hasAttribute('data-user-message-action') ||
            p.tagName === 'BUTTON')) { blocked = true; break; }
        p = p.parentElement;
      }
      if (blocked) continue;
      usable.push(b);
    }
    if (!usable.length) return '';

    // Keep only the outermost, so nested prose is not counted twice.
    var outer = [];
    for (var j = 0; j < usable.length; j++) {
      var inside = false;
      for (var k = 0; k < usable.length; k++) {
        if (j !== k && usable[k].contains && usable[k].contains(usable[j])) { inside = true; break; }
      }
      if (!inside) outer.push(usable[j]);
    }

    var parts = [];
    for (var m = 0; m < outer.length; m++) {
      var t = cleanText(textOf(outer[m], true));
      if (t) parts.push(t);
    }
    return parts.join('\n\n');
  }

  /* ---------- dismissing Arena's feedback card ----------
   *
   * It appears after every reply and takes over the composer, which blocks
   * typing. Closing it answers NOTHING: ✕ and Esc are "not now", not "Да"
   * or "Нет". So dismissing it is not casting a vote on the user's behalf —
   * it is the same as the user pressing Esc, which they would do anyway.
   *
   * What we still never do: click any answer inside it.
   */
  var VOTE = /^(да|нет|yes|no|👍|👎|thumbs?)/i;
  var CONTINUE = /(продолжить|продолжай|continue|keep going|resume)/i;

  /* Find the feedback card WITHOUT assuming it is a dialog.
   *
   * v0.7.7 looked for [role="dialog"] and friends. It found nothing — the card
   * is rendered inline in the transcript, replaces the composer, and carries no
   * role at all. Result: cardsClosed stayed 0 while the card sat on screen
   * blocking every send.
   *
   * So: locate it by what it contains — the vote buttons. Two or more of them
   * sharing an ancestor means that ancestor is the card. */
  function feedbackCard() {
    /* The page publishes a real attribute for this panel. Use it. */
    var direct = document.querySelector('[data-perf-target="review"]');
    if (direct && visible(direct)) return direct;

    /* Fallback: find it by the vote buttons and take the OUTERMOST ancestor
     * that still looks like a card. Taking the innermost was a bug: the votes
     * sit in a divide-y list, and the close button is in the header above that
     * list, so the innermost ancestor had the votes but no way out. */
    var all = document.querySelectorAll('button, [role="button"]');
    var votes = [];
    for (var i = 0; i < all.length; i++) {
      var b = all[i];
      if (!visible(b)) continue;
      var label = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).trim();
      if (label.length > 40) continue;
      if (VOTE.test(label) || CONTINUE.test(label)) votes.push(b);
    }
    if (votes.length < 2) return null;

    var node = votes[0].parentElement;
    var card = null;
    for (var d = 0; d < 10 && node && node !== document.body; d++) {
      var inside = 0;
      for (var v = 0; v < votes.length; v++) if (node.contains(votes[v])) inside++;
      if (inside < 2) break;              // gone above the votes: stop
      var r = node.getBoundingClientRect();
      if (r.width > 0 && r.width < 1000 && r.height < 800) card = node;
      node = node.parentElement;
    }
    return card;
  }

  /* The panel's own close control. Its label is "Close review panel" — not a
   * bare "Close", so an exact-match test misses it. Never a vote. */
  function closeControl(card) {
    var btns = card.querySelectorAll('button, [role="button"]');
    var best = null, bestRight = -1;
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      var label = ((b.getAttribute('aria-label') || '') + ' ' +
                   (b.title || '') + ' ' +
                   (b.innerText || '')).trim();
      if (VOTE.test(label) || CONTINUE.test(label)) continue;
      if (/close|dismiss|esc|закрыть/i.test(label)) return b;
      var r = b.getBoundingClientRect();
      if (r.width > 0 && r.width < 46 && r.height < 46) {
        if (r.right > bestRight) { bestRight = r.right; best = b; }
      }
    }
    return best;
  }

  /* Returns what happened, so the panel can say it rather than pretend. */
  function dismissFeedback() {
    var card = feedbackCard();
    if (!card) return { found: false };
    var btn = closeControl(card);
    if (btn) {
      try { btn.click(); } catch (e) {}
      return { found: true, via: 'button', closed: !feedbackCard() };
    }
    try {
      card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, which: 27, bubbles: true }));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, which: 27, bubbles: true }));
    } catch (e) {}
    return { found: true, via: 'escape', closed: !feedbackCard() };
  }

  function describeTurn(turn) {
    var id = turn.getAttribute('data-chat-message-id') || turn.id || '';
    return 'turn#' + String(id).slice(0, 8);
  }

  function findLastReply(composer) {
    /* 0. Structured path. If the page publishes turn boundaries, use them
     *    and NOTHING else: no scoring, no colour, no timing. Mixing the two
     *    is how a status row gets reported as an answer on one poll and a
     *    prose blob on the next. */
    var structured = document.querySelectorAll(TURN);
    if (structured.length) {
      var turn = findTurn();
      if (!turn) return null;
      var ttext = stripStatusRows(answerText(turn));
      if (!ttext) return null;      // a step, not an answer — wait for the answer
      return {
        el: turn,
        desc: describeTurn(turn),
        role: 'assistant',
        score: 100,
        chars: ttext.length,
        text: ttext,
        preview: ttext.slice(0, 120)
      };
    }

    /* The composer is only used to SKIP the input box. When it is missing —
     * which happens while the feedback card is up, its own editor counts as a
     * contenteditable and `visible()` rejects it — refusing to work at all
     * means no reply can be read during the one moment the user is most
     * likely to look. So: read anyway, just without the exclusion. */
    var hadComposer = !!composer;
    var candidates = document.querySelectorAll(
      '.prose, [class*="prose"], [class*="markdown"], [data-message-author-role], [data-role], article');
    var composerRoot = composer
      ? (composer.closest('form, [class*="composer"], [class*="input"]') || composer)
      : null;
    var all = document.querySelectorAll('body *');

    /* 1. Collect every element that plausibly is an assistant message and
     *    passes the score FILTER. Score is not a ranking signal any more:
     *    ranking by score meant an older, better-marked message beat the
     *    newest one, which is exactly the bug that was reported. */
    var good = [];
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (hadComposer && (el === composer || el.contains(composer))) continue;
      if (composerRoot && composerRoot.contains(el)) continue;
      if (!visible(el)) continue;
      if (isChrome(el)) continue;

      var text = (el.innerText || '').trim();
      if (text.length < 2) continue;
      if (looksLikeLabel(text)) continue;

      if (replyScore(el, roleOf(el)) <= 0) continue;
      good.push(el);
    }
    if (!good.length) return null;

    /* 1b. Mark filled bubbles — the user's messages. Computed once for the
     *     whole set so "narrow" can be judged against the widest candidate
     *     rather than a guessed pixel number. If it would remove everything we
     *     leave it alone: a page with a tinted transcript must still work. */
    try {
      var canvas = rgbOf(global.DoorstepTheme && global.DoorstepTheme.palette
        ? global.DoorstepTheme.palette().bg : '');
      var widest = 0;
      for (var w = 0; w < good.length; w++) {
        var wr = good[w].getBoundingClientRect();
        if (wr.width > widest) widest = wr.width;
      }
      var marked = 0;
      for (var b = 0; b < good.length; b++) {
        var f = fillOf(good[b]);
        if (!f) continue;
        var fb = rgbOf(f.bg);
        if (!fb || (canvas && fb[0] === canvas[0] && fb[1] === canvas[1] && fb[2] === canvas[2])) continue;
        var br = good[b].getBoundingClientRect();
        if (widest > 0 && br.width < widest * 0.75) { good[b].__dzBubble = true; marked++; }
      }
      if (marked === good.length) {
        for (var u = 0; u < good.length; u++) good[u].__dzBubble = false;
      }
      good = good.filter(function (e) { return replyScore(e, roleOf(e)) > 0; });
      if (!good.length) return null;

      /* 1c. Faded text is reasoning. Same guard as the bubble pass: if every
       *     surviving candidate is faded, the page has a low-contrast theme and
       *     the signal means nothing — ignore it rather than return nothing. */
      var faded = 0;
      for (var q = 0; q < good.length; q++) {
        good[q].__dzFaded = isFaded(good[q]);
        if (good[q].__dzFaded) faded++;
      }
      if (faded === good.length) {
        for (var q2 = 0; q2 < good.length; q2++) good[q2].__dzFaded = false;
      } else if (faded) {
        good = good.filter(function (e) { return !e.__dzFaded; });
      }
      if (!good.length) return null;
    } catch (e) { /* geometry unavailable: fall through unfiltered */ }

    /* 2. Drop containers. A transcript wrapper carries a prose class too, so
     *    it passes the filter — but it is the *sum* of the messages, and being
     *    last it would swallow everything. A node holding two or more other
     *    candidates is a container, not a message. Reported: a 3531-character
     *    wrapper was chosen because it grew with every reply. */
    var cleaned = [];
    for (var c = 0; c < good.length; c++) {
      var inner = 0, self = good[c];
      for (var d = 0; d < good.length; d++) {
        if (good[d] !== self && self.contains(good[d])) inner++;
      }
      if (inner < 2) cleaned.push(self);
    }
    if (!cleaned.length) cleaned = good;

    /* 3. Take the one latest in document order. */
    var pool = cleaned;
    var last = pool[0];
    for (var j = 1; j < pool.length; j++) {
      if (last.compareDocumentPosition(pool[j]) & Node.DOCUMENT_POSITION_FOLLOWING) {
        last = pool[j];
      }
    }

    /* 3. Climb to the message block, but not to the whole transcript.
     *    A parent is part of the same message if it is a candidate and is not
     *    much bigger than what we already have. The transcript container would
     *    be many times larger and is rejected. */
    var pooled = cleaned;
    var block = last;
    var blockLen = (block.innerText || '').trim().length;
    for (var guard = 0; guard < 6; guard++) {
      var parent = block.parentElement;
      if (!parent || parent === document.body) break;
      var isCandidate = parent.closest
        ? /prose|markdown|article|data-role|data-message/i.test(
            String(parent.className || '') + ' ' + parent.tagName)
        : false;
      var parentLen = (parent.innerText || '').trim().length;
      if (!isCandidate) break;
      if (parentLen > blockLen * 3 + 200) break;     // too big: transcript, stop
      // Must not straddle another message: no earlier candidate inside it.
      var straddles = false;
      for (var k = 0; k < pooled.length; k++) {
        if (pooled[k] !== last && parent.contains(pooled[k]) &&
            !(last.contains(pooled[k]))) { straddles = true; break; }
      }
      if (straddles) break;
      block = parent;
      blockLen = parentLen;
    }

    var finalText = (block.innerText || '').trim();
    if (!finalText) return null;

    return {
      el: block,
      desc: describe(block),
      role: roleOf(block) || 'unknown',
      chars: finalText.length,
      text: finalText,
      preview: finalText.slice(0, 120)
    };
  }

  /* Everything we need to know about the composer before we try to type. */
  function composerInfo(el) {
    if (!el) return null;
    var cls = String(el.className || '');
    return {
      desc: describe(el),
      tag: el.tagName.toLowerCase(),
      isContentEditable: el.isContentEditable === true ||
        el.getAttribute('contenteditable') === 'true' ||
        el.getAttribute('contenteditable') === '',
      isProseMirror: /ProseMirror/.test(cls),
      isTiptap: /tiptap/i.test(cls),
      readOnly: el.getAttribute('contenteditable') === 'false' || el.readOnly === true,
      box: box(el)
    };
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

  /* Arena's own sidebar toggle. Needed because the panel only has a home when
   * their sidebar is collapsed — so "open panel" has to collapse theirs.
   *
   * Heuristic: a small clickable element in the header near the left edge whose
   * label or position says "sidebar". Cheap to check, cheap to fail. */
  function findSidebarToggle(sidebarW) {
    var nodes = document.querySelectorAll('header button, [role="button"], button, a[role="button"]');
    var best = null;
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var r = el.getBoundingClientRect();
      if (r.width < 16 || r.width > 64) continue;
      if (r.height < 16 || r.height > 64) continue;
      if (r.top > 80) continue;                    // must be in the top bar
      if (r.left > (sidebarW || 64) + 80) continue; // must be on the far left
      if (!visible(el)) continue;

      var label = [
        el.getAttribute('aria-label'), el.getAttribute('title'),
        el.getAttribute('data-testid'), el.getAttribute('data-state')
      ].join(' ').toLowerCase();

      var score = 0;
      if (/sidebar|menu|collapse|expand|panel|hamburger/.test(label)) score += 10;
      if (r.left < 12) score += 2;

      if (score > 0 && (!best || score > best.score)) {
        best = { el: el, score: score, desc: describe(el) };
      }
    }
    return best;
  }

  var lastToggle = null;

  function measure() {
    var sidebar = findSidebar();
    var header = findHeader();
    var composer = findComposer();

    var sidebarW = sidebar ? sidebar.w : 0;
    // A collapsed rail is thin; an expanded sidebar is wide enough to want its
    // space back. The panel yields entirely in that case (decisions.md #6).
    var expanded = sidebarW > 120;

    var toggle = findSidebarToggle(sidebarW);
    lastToggle = toggle ? toggle.el : null;

    return {
      toggleDesc: toggle ? toggle.desc : 'none',
      toggleEl: toggle ? toggle.el : null,
      // Clamped: a header taller than a header is a misdetection, and a wrong
      // top offset shifts the whole panel.
      headerH: header ? Math.max(0, Math.min(header.h, 80)) : 52,
      sidebarW: sidebarW,
      sidebarExpanded: expanded,
      sidebarDesc: sidebar ? describe(sidebar.el) : 'none',
      headerDesc: header ? describe(header.el) : 'none',
      composerDesc: composer ? describe(composer) : 'none',
      composerEl: composer,
      composerInfo: composerInfo(composer),
      composerBox: composer ? box(composer) : null,

      /* The last assistant message. Arena renders assistant turns as the
       * elements that contain markdown; we take the last one that is not the
       * composer's ancestor. Reported for step 3a, used by the reader below. */
      lastReply: findLastReply(composer),
      viewport: [window.innerWidth, window.innerHeight]
    };
  }

  global.DoorstepMeasure = {
    measure: measure,
    describe: describe,
    /* The sidebar toggle from the most recent measurement, if any. */
    toggle: function () { return lastToggle; },
    headerScore: headerScore,
    replyScore: replyScore,
    roleOf: roleOf,
    isChrome: isChrome,
    isTransient: isTransient,
    stripStatusRows: stripStatusRows,
    feedbackCard: feedbackCard,
    closeControl: closeControl,
    dismissFeedback: dismissFeedback,
    answerText: answerText,
    isFaded: isFaded,
    isVisible: visible,
    looksLikeLabel: looksLikeLabel,
    findLastReply: findLastReply
  };
})(window);

/* ------------------------------------------------------------------ *
 * Theme sampling
 *
 * Hard-coding colours means being wrong the moment Arena changes theme,
 * or the user runs light mode. So we sample the page's own canvas and
 * text colour and derive everything else from them.
 * ------------------------------------------------------------------ */
(function (global) {
  'use strict';

  function parse(c) {
    if (!c) return null;
    var m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    var p = m[1].split(',').map(function (x) { return parseFloat(x.trim()); });
    if (p.length < 3) return null;
    var a = p.length > 3 ? p[3] : 1;
    if (a === 0) return null;                       // transparent is not a colour
    return { r: p[0], g: p[1], b: p[2] };
  }

  function str(c) {
    return 'rgb(' + Math.round(c.r) + ',' + Math.round(c.g) + ',' + Math.round(c.b) + ')';
  }

  function mix(a, b, t) {
    return {
      r: a.r + (b.r - a.r) * t,
      g: a.g + (b.g - a.g) * t,
      b: a.b + (b.b - a.b) * t
    };
  }

  function lum(c) {
    return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
  }

  function canvasColor() {
    var order = [document.body, document.documentElement];
    for (var i = 0; i < order.length; i++) {
      var c = parse(getComputedStyle(order[i]).backgroundColor);
      if (c) return c;
    }
    // Nothing on body/html: take the largest visible child's background.
    var best = null, area = 0;
    var kids = document.body ? document.body.querySelectorAll('div, main, section') : [];
    for (var j = 0; j < kids.length && j < 200; j++) {
      var el = kids[j];
      var r = el.getBoundingClientRect();
      var a = r.width * r.height;
      if (a <= area) continue;
      var col = parse(getComputedStyle(el).backgroundColor);
      if (!col) continue;
      area = a; best = col;
    }
    return best || { r: 24, g: 24, b: 26 };
  }

  function textColor() {
    var c = parse(getComputedStyle(document.body).color);
    if (c && lum(c) > 0.05) return c;
    return { r: 231, g: 231, b: 234 };
  }

  /* Returns a full palette derived from the page, ready to be applied as CSS
   * custom properties on the panel. */
  function palette() {
    var bg = canvasColor();
    var light = lum(bg) > 0.5;
    var ink = light ? { r: 24, g: 24, b: 24 } : { r: 255, g: 255, b: 255 };
    var fg = textColor();
    if (light && lum(fg) > 0.7) fg = ink;

    return {
      bg: str(bg),
      raise: str(mix(bg, ink, light ? 0.05 : 0.045)),
      raise2: str(mix(bg, ink, light ? 0.09 : 0.075)),
      // The pill floats over OTHER surfaces (Arena's sidebar, the chat), so it
      // needs to separate from them, not just from the canvas. Hence a stronger
      // lift than the panel's own surfaces.
      lift: str(mix(bg, ink, light ? 0.10 : 0.16)),
      line: str(mix(bg, ink, light ? 0.12 : 0.10)),
      text: str(fg),
      dim: str(mix(fg, bg, 0.42)),
      faint: str(mix(fg, bg, 0.62)),
      // Accents, mildly tuned for the sampled background.
      green: light ? 'rgb(22,128,84)' : 'rgb(74,199,141)',
      amber: light ? 'rgb(154,96,10)' : 'rgb(224,163,62)',
      orange: light ? 'rgb(176,94,26)' : 'rgb(224,139,62)',
      scheme: light ? 'light' : 'dark'
    };
  }

  global.DoorstepTheme = { palette: palette };
})(window);
