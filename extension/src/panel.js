/* Doorstep — the panel.
 *
 * Owns: layout, the file tree, the approval card, undo, the status pill, and the
 * debug overlay.
 * Does NOT own: policy, tool schemas, the agent loop. Those live in the daemon.
 *
 * Positioning: the panel is placed *after* Arena's sidebar and *below* its header,
 * using measurements supplied at runtime — never hard-coded offsets.
 */
(function (global) {
  'use strict';

  var CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }

    /* Palette comes from the host page at runtime (DoorstepTheme).
       The fallbacks below are only used for the first frame. */
    .frame, .pill, .dbg {
      --bg: #1c1c20;
      --raise: #232327;
      --raise2: #26262b;
      --line: #2e2e34;
      --ink: #e7e7ea;
      --dim: #8f8f99;
      --faint: #62626b;
      --green: #4bcf8f;
      --amber: #e0a33e;
      --orange: #e08b3e;
      --amber-bg: #221d14;
      --amber-line: #4a3a1c;
      --amber-ink: #f0e6d4;
      --amber-note: #a8967a;
      --stage: #17171a;
    }

    .frame {
      position: fixed;
      left: 0; top: 0; bottom: 0;
      width: 260px;
      display: flex;
      flex-direction: column;
      background: var(--bg);
      border-right: 1px solid var(--line);
      color: var(--ink);
      font: 13px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
      transition: opacity .12s ease, transform .12s ease;
      z-index: 2147483000;
    }
    .frame.hidden { opacity: 0; transform: translateX(-8px); pointer-events: none; }

    .head {
      display: flex; align-items: center; gap: 6px;
      padding: 9px 11px;
      border-bottom: 1px solid var(--raise2);
      -webkit-user-select: none; user-select: none;
    }
    .brand { font-size: 11px; font-weight: 700; letter-spacing: .09em; }
    .close {
      margin-left: 6px; width: 16px; height: 16px; line-height: 14px;
      text-align: center; border-radius: 4px; border: 1px solid transparent;
      background: none; color: var(--faint); font: inherit; font-size: 12px;
      cursor: pointer; padding: 0; display: none;
    }
    .close:hover { color: var(--ink); border-color: var(--line); background: var(--raise2); }
    /* Only meaningful when the user has pulled the panel up over the sidebar. */
    .close { display: block; }          /* always available while the panel is up */
    :host(.forced) .frame.pulled { box-shadow: 0 0 0 1px var(--line), 0 12px 40px rgba(0,0,0,.55); }
    .status { display: flex; align-items: center; gap: 5px; font-size: 10.5px; color: var(--dim); margin-left: auto; }
    .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--green); flex: 0 0 auto; }
    .dot.idle { background: var(--faint); }
    .dot.waiting { background: var(--amber); }
    .dot.working { animation: dz-pulse 1.6s ease-in-out infinite; }
    @keyframes dz-pulse { 0%,100%{opacity:1} 50%{opacity:.35} }

    .grant {
      margin: 8px 8px 6px; padding: 6px 8px;
      background: var(--raise); border: 1px solid var(--line); border-radius: 6px;
      display: flex; align-items: center; gap: 6px; font-size: 12px;
      cursor: pointer; flex: 0 0 auto;
    }
    .grant:hover { border-color: var(--line); filter: brightness(1.35); }
    .grant .chev { margin-left: auto; color: var(--faint); font-size: 9px; }

    .tree { flex: 1; overflow-y: auto; padding: 2px 5px 8px; }
    .row {
      display: flex; align-items: center; gap: 6px;
      padding: 3px 7px; border-radius: 5px;
      font-size: 12px; white-space: nowrap;
    }
    .row:hover { background: var(--raise2); }
    .row .name { overflow: hidden; text-overflow: ellipsis; }
    .row .ico, .row .file { color: var(--dim); flex: 0 0 auto; }
    .row.dim { color: var(--faint); }
    .row.dim .file { color: var(--faint); }
    .mark { margin-left: auto; flex: 0 0 auto; }
    .mark.changed { width: 5px; height: 5px; border-radius: 50%; background: var(--orange); }
    .mark.locked { font-size: 9px; color: var(--amber); }
    .t1 { padding-left: 7px; }
    .t2 { padding-left: 23px; }

    .card {
      margin: 0 8px 8px; padding: 9px 10px 10px;
      border: 1px solid var(--amber-line); background: var(--amber-bg); border-radius: 8px;
      flex: 0 0 auto;
    }
    .card[hidden] { display: none; }
    .kicker {
      font-size: 9.5px; letter-spacing: .09em; font-weight: 700;
      color: var(--amber); display: flex; align-items: center; gap: 5px;
    }
    .cmd {
      font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
      font-size: 11.5px; line-height: 1.45; margin: 6px 0 2px;
      word-break: break-all; color: var(--amber-ink);
    }
    .note { font-size: 10px; color: var(--amber-note); margin-bottom: 8px; }
    .btns { display: flex; gap: 5px; }
    .btn {
      font: inherit; font-size: 11.5px; padding: 4px 12px; border-radius: 6px;
      border: 1px solid var(--line); background: var(--raise2); color: var(--ink); cursor: pointer;
    }
    .btn:hover { filter: brightness(1.25); }
    .btn.run { background: #2f6a4e; border-color: #3d8462; color: #eafaf1; }
    .btn.run:hover { background: #377a5a; }

    /* ---------- chat adapter (step 3a) ---------- */
    .chat {
      border-top: 1px solid var(--raise2);
      padding: 9px 10px 10px; display: grid; gap: 7px; flex: 0 0 auto;
    }
    .chat-head { display: flex; align-items: center; justify-content: space-between; }
    .chat-title { font-size: 9px; letter-spacing: .09em; font-weight: 700; color: var(--faint); }
    .chat-live {
  font: 600 9.5px/1 ui-monospace, monospace;
  letter-spacing: .06em; text-transform: uppercase;
  color: var(--dz-green); border: 1px solid var(--dz-line);
  border-radius: 99px; padding: 3px 7px;
}
.chat-arm {
      font: inherit; font-size: 9.5px; letter-spacing: .06em; text-transform: uppercase;
      padding: 2px 8px; border-radius: 999px; cursor: pointer;
      border: 1px solid var(--line); background: var(--raise); color: var(--dim);
    }
    .chat-arm.on { border-color: var(--amber); color: var(--amber); background: transparent; }
    .chat-rows { display: grid; gap: 3px; font-size: 10.5px; }
    .chat-rows .r { display: flex; gap: 6px; color: var(--dim); }
    .chat-rows .r b { font-weight: 500; color: var(--faint); min-width: 52px; }
    .chat-rows .r span { color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .chat-rows .r .ok { color: var(--green); }
    .chat-rows .r .bad { color: var(--amber); }
    .chat-btns { display: flex; gap: 6px; }
    .chat-btns .btn { font-size: 10.5px; padding: 3px 9px; }
    .chat-btns .btn:disabled { opacity: .35; cursor: default; }
    .chat-btns .btn.auto-on { border-color: var(--green); color: var(--green); background: transparent; }
    .chat-note { font-size: 9.5px; color: var(--faint); line-height: 1.4; }

    .foot {
      border-top: 1px solid var(--raise2); padding: 7px 10px 9px;
      display: grid; gap: 5px; flex: 0 0 auto;
    }
    .undo {
      display: flex; align-items: center; gap: 6px;
      font-size: 11.5px; color: var(--dim);
      background: none; border: 0; padding: 3px 0; cursor: pointer; font: inherit;
      text-align: left;
    }
    .undo:hover { color: var(--ink); }
    /* Second close affordance, at the bottom of the panel: the header X is far
       away when you are working with the approval card. */
    .dz-close-foot {
      margin-top: 2px; border: 1px solid transparent; border-radius: 5px;
      padding: 3px 6px; margin-left: -6px;
    }
    .dz-close-foot:hover { border-color: var(--line); background: var(--raise2); }
    .undo:disabled { opacity: .35; cursor: default; }
    .visited { font-size: 10px; color: var(--faint); line-height: 1.35; }

    .pill {
      position: fixed; left: 12px; bottom: 12px;
      display: none; align-items: center; gap: 6px;
      /* A stronger surface than the panel: this floats over OTHER elements
         (Arena's sidebar, the chat) and must stay legible on all of them. */
      background: var(--lift); border: 1px solid var(--line); border-radius: 999px;
      padding: 5px 11px 5px 9px; font-size: 11.5px; color: var(--ink);
      cursor: pointer; z-index: 2147483647;
      box-shadow: 0 6px 22px rgba(0,0,0,.5), 0 0 0 1px rgba(0,0,0,.25);
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      white-space: nowrap;
    }
    .pill:hover { filter: brightness(1.15); }
    .pill .txt { color: var(--ink); }
    .pill .sub { color: var(--dim); }
    /* The 'show-pill' class lives on the HOST element, which is outside this
       shadow root. Only :host() can see it. */
    :host(.show-pill) .pill { display: flex; }

    /* ---------- bubble: the request, out of the panel ---------- */
    .bubble {
      position: fixed; left: 12px; bottom: 12px;
      width: 286px; display: none; flex-direction: column;
      background: var(--amber-bg); border: 1px solid var(--amber-line);
      border-radius: 10px; padding: 11px 12px 12px;
      box-shadow: 0 10px 34px rgba(0,0,0,.5), 0 0 0 1px rgba(0,0,0,.2);
      z-index: 2147483647;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    }
    .bubble.on { display: flex; }
    .bubble .kicker { margin-bottom: 7px; }
    .bubble .cmd {
      font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
      font-size: 11.5px; line-height: 1.45; color: var(--amber-ink);
      word-break: break-all; margin: 0 0 3px;
    }
    .bubble .note { font-size: 10px; color: var(--amber-note); margin: 0 0 10px; }
    .bubble .btns { display: flex; gap: 6px; align-items: center; }
    .bubble .btn { font-size: 11.5px; padding: 4px 12px; }
    .bubble .more {
      margin-left: auto; background: none; border: 0; padding: 2px 0;
      font: inherit; font-size: 10.5px; color: var(--amber-note);
      cursor: pointer; text-decoration: underline;
    }
    .bubble .more:hover { color: var(--amber-ink); }
    .bubble .arrow {
      position: absolute; left: 16px; bottom: -6px; width: 10px; height: 10px;
      background: var(--amber-bg); border-right: 1px solid var(--amber-line);
      border-bottom: 1px solid var(--amber-line); transform: rotate(45deg);
    }

    /* ---------- debug overlay ---------- */
    .dbg {
      position: fixed; left: 0; right: 0; bottom: 0;
      max-height: 46vh; overflow: auto;
      background: var(--stage); border-top: 1px solid var(--line);
      font-family: ui-monospace, Consolas, monospace; font-size: 10.5px;
      color: var(--dim); padding: 10px 12px 46px; display: none;
      z-index: 2147483002;
    }
    :host(.show-debug) .dbg { display: block; }
    .dbg h4 { margin: 0 0 6px; font-size: 10.5px; color: var(--ink); letter-spacing: .06em; }
    .dbg table { border-collapse: collapse; width: 100%; max-width: 900px; }
    .dbg td { padding: 1px 10px 1px 0; vertical-align: top; white-space: nowrap; }
    .dbg td:first-child { color: var(--faint); width: 92px; }
    .dbg .ok { color: var(--green); }
    .dbg .bad { color: var(--amber); }
    .dbg-close {
      position: fixed; right: 12px; bottom: 12px; z-index: 2147483003;
      display: none; font: inherit; font-size: 11px;
      background: var(--raise2); border: 1px solid var(--line); border-radius: 6px;
      color: var(--ink); padding: 5px 11px; cursor: pointer;
    }
    :host(.show-debug) .dbg-close { display: block; }
  `;

  function build() {
    var style = document.createElement('style');
    style.textContent = CSS;

    var frame = document.createElement('div');
    frame.className = 'frame';
    frame.id = 'dzFrame';
    frame.innerHTML = [
      '<div class="head">',
      '  <span class="brand">DOORSTEP</span>',
      '  <button class="close" id="dzClose" title="Close (back to yielding)">✕</button>',
      '  <span class="status"><span class="dot working" id="dzDot"></span><span id="dzStatus">working</span></span>',
      '</div>',
      '<div class="grant" title="Switching folders happens in the tray app on your PC">',
      '  <span class="ico">▢</span> @site <span class="chev">⌄</span>',
      '</div>',
      '<div class="tree">',
      '  <div class="row t1"><span class="ico">▾</span><span class="file">▢</span><span class="name">src</span></div>',
      '  <div class="row t2"><span class="file">▤</span><span class="name">gallery.tsx</span><span class="mark changed"></span></div>',
      '  <div class="row t2"><span class="file">▤</span><span class="name">index.tsx</span><span class="mark changed"></span></div>',
      '  <div class="row t1"><span class="ico">▸</span><span class="file">▢</span><span class="name">public</span></div>',
      '  <div class="row t1 dim"><span class="file">▤</span><span class="name">package.json</span></div>',
      '  <div class="row t1"><span class="file">▢</span><span class="name">assets</span><span class="mark locked">🔒</span></div>',
      '</div>',
      /* Nothing is connected, so nothing can be pending. This card used to say
       * RUN THIS? and offer Run/Skip, which looked like a live approval and came
       * back on every page load — a page reload cannot "restore" a request that
       * never existed. It is a preview of the card's shape, and it says so. */
      '<div class="card" id="dzCard" hidden>',
      '  <div class="kicker"><span class="dot idle" style="width:5px;height:5px"></span> EXAMPLE</div>',
      '  <div class="cmd">move assets/*.png assets/img/</div>',
      '  <div class="note">what an approval will look like · nothing is connected</div>',
      '  <div class="btns"><button class="btn run" id="dzRun" disabled>Run</button><button class="btn" id="dzSkip" disabled>Skip</button></div>',
      '</div>',
      '<div class="chat" id="dzChat">',
      '  <div class="chat-head">',
      '    <span class="chat-title">CHAT ADAPTER</span>',
      '    <span class="chat-live" id="dzLive">watching</span>',
      '  </div>',
      '  <div class="chat-rows" id="dzChatRows"></div>',
      '  <div class="chat-btns">',
      '    <button class="btn" id="dzRead">Read last reply</button>',
      '    <button class="btn" id="dzFollow">Follow-up: one</button>',
      '    <button class="btn" id="dzLoop">Loop: 3</button>',
      '  </div>',
      '  <div class="chat-note" id="dzFollowNote" style="display:none"></div>',
      '  <div class="chat-note" id="dzChatNote">Watching for new replies. Nothing is sent anywhere.</div>',
      '  <div class="chat-rows" id="dzTraceBox"></div>',
      '  <div class="btns" style="margin-top:6px">',
      '    <button class="btn" id="dzSnapshot">Copy page snapshot</button>',
      '    <button class="btn" id="dzTrace">Copy trace</button>',
      '  </div>',
      '</div>',
      '<div class="foot">',
      '  <button class="undo" id="dzUndo" disabled>⟲ Undo last turn</button>',
      '  <button class="undo dz-close-foot" id="dzCloseFoot" title="Close (Esc)">✕ Close panel</button>',
      '  <div class="visited" id="dzVisited">demo data — nothing is connected yet</div>',
      '</div>'
    ].join('\n');

    var pill = document.createElement('button');
    pill.className = 'pill';
    pill.id = 'dzPill';
    pill.innerHTML = '<span class="dot waiting" id="dzPillDot"></span>' +
                     '<span class="txt" id="dzPillText">watching</span>' +
                     '<span class="sub" id="dzPillWhere">@site</span>';

    var bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.id = 'dzBubble';
    bubble.innerHTML = [
      '<div class="kicker"><span class="dot waiting" style="width:5px;height:5px"></span> RUN THIS?</div>',
      '<div class="cmd" id="dzBubbleCmd">move assets/*.png assets/img/</div>',
      '<div class="note" id="dzBubbleNote">inside @site · requested by this session</div>',
      '<div class="btns">',
      '  <button class="btn run" id="dzBubbleRun">Run</button>',
      '  <button class="btn" id="dzBubbleSkip">Skip</button>',
      '  <button class="more" id="dzBubbleMore">open panel</button>',
      '</div>',
      '<span class="arrow"></span>'
    ].join('');

    var dbg = document.createElement('div');
    dbg.className = 'dbg';
    dbg.id = 'dzDbg';

    var close = document.createElement('button');
    close.className = 'dbg-close';
    close.id = 'dzDbgClose';
    close.textContent = 'hide debug';

    var live = document.createElement('div');
    live.appendChild(style);
    live.appendChild(frame);
    live.appendChild(pill);
    live.appendChild(bubble);
    live.appendChild(dbg);
    live.appendChild(close);
    return live;
  }

  /* Paint the panel with a palette derived from the host page.
   * Called on mount and whenever the page's theme might have changed. */
  function applyPalette(live, p) {
    var box = live.querySelector('.frame');
    var pill = live.querySelector('.pill');
    var dbg = live.querySelector('.dbg');
    var bubble = live.querySelector('.bubble');
    [box, pill, dbg, bubble].forEach(function (el) {
      if (!el) return;
      el.style.setProperty('--bg', p.bg);
      el.style.setProperty('--raise', p.raise);
      el.style.setProperty('--raise2', p.raise2);
      el.style.setProperty('--lift', p.lift || p.raise2);
      el.style.setProperty('--line', p.line);
      el.style.setProperty('--ink', p.text);
      el.style.setProperty('--dim', p.dim);
      el.style.setProperty('--faint', p.faint);
      el.style.setProperty('--green', p.green);
      el.style.setProperty('--amber', p.amber);
      el.style.setProperty('--orange', p.orange);
      el.style.setProperty('--stage', p.bg);
      // The approval card borrows the amber accent, mixed down into the canvas
      // so it reads as a warning without becoming a foreign colour block.
      el.style.setProperty('--amber-bg', p.scheme === 'light' ? '#fdf6e8' : '#2a2317');
      el.style.setProperty('--amber-line', p.scheme === 'light' ? '#e6cf9f' : '#4f4022');
      el.style.setProperty('--amber-ink', p.scheme === 'light' ? '#4a3410' : '#f2e8d6');
      el.style.setProperty('--amber-note', p.scheme === 'light' ? '#8a7247' : '#b09a76');
    });
  }

  global.DoorstepPanel = { build: build, applyPalette: applyPalette };
})(window);
