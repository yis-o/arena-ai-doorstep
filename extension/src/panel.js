/* Doorstep — the panel.
 *
 * Owns: layout, the file tree, the approval card, undo, the status pill.
 * Does NOT own: policy, tool schemas, the agent loop. Those live in the daemon.
 *
 * Step 2 state: the tree and the card are demo data. The point of this step is
 * to prove the panel can live on the real page and survive it re-rendering.
 */
(function (global) {
  'use strict';

  var CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }

    .wrap {
      position: fixed;
      top: 0; bottom: 0; left: 0;
      width: 260px;
      display: flex;
      flex-direction: column;
      background: #1c1c20;
      border-right: 1px solid #2e2e34;
      color: #e7e7ea;
      font: 13px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
      transition: margin-left .18s ease, opacity .18s ease;
      z-index: 2147483000;
    }
    .wrap.hidden { margin-left: -260px; opacity: 0; pointer-events: none; }

    .head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 13px 13px 9px;
      -webkit-user-select: none; user-select: none;
    }
    .brand { font-size: 12px; font-weight: 700; letter-spacing: .09em; }
    .status { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #8f8f99; }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: #4bcf8f; flex: 0 0 auto; }
    .dot.idle { background: #62626b; }
    .dot.waiting { background: #e0a33e; }
    .dot.working { animation: dz-pulse 1.6s ease-in-out infinite; }
    @keyframes dz-pulse { 0%,100%{opacity:1} 50%{opacity:.35} }

    .grant {
      margin: 0 10px 8px; padding: 7px 9px;
      background: #232327; border: 1px solid #2e2e34; border-radius: 6px;
      display: flex; align-items: center; gap: 7px; font-size: 12.5px;
      cursor: pointer;
    }
    .grant:hover { border-color: #3d3d45; }
    .grant .chev { margin-left: auto; color: #62626b; font-size: 10px; }

    .tree { flex: 1; overflow-y: auto; padding: 2px 6px 10px; }
    .row {
      display: flex; align-items: center; gap: 6px;
      padding: 3px 8px; border-radius: 5px;
      font-size: 12.5px; white-space: nowrap;
    }
    .row:hover { background: #26262b; }
    .row .name { overflow: hidden; text-overflow: ellipsis; }
    .row .ico, .row .file { color: #8f8f99; flex: 0 0 auto; }
    .row.dim { color: #62626b; }
    .row.dim .file { color: #62626b; }
    .mark { margin-left: auto; flex: 0 0 auto; }
    .mark.changed { width: 6px; height: 6px; border-radius: 50%; background: #e08b3e; }
    .mark.locked { font-size: 10px; color: #e0a33e; }
    .t1 { padding-left: 8px; }
    .t2 { padding-left: 26px; }

    .card {
      margin: 0 10px 10px; padding: 10px 11px 11px;
      border: 1px solid #4a3a1c; background: #221d14; border-radius: 8px;
    }
    .card[hidden] { display: none; }
    .kicker {
      font-size: 10px; letter-spacing: .09em; font-weight: 700;
      color: #e0a33e; display: flex; align-items: center; gap: 6px;
    }
    .cmd {
      font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
      font-size: 12px; line-height: 1.45; margin: 7px 0 2px;
      word-break: break-all; color: #f0e6d4;
    }
    .note { font-size: 10.5px; color: #a8967a; margin-bottom: 9px; }
    .btns { display: flex; gap: 6px; }
    .btn {
      font: inherit; font-size: 12px; padding: 5px 14px; border-radius: 6px;
      border: 1px solid #2e2e34; background: #2a2a30; color: #e7e7ea; cursor: pointer;
    }
    .btn:hover { background: #33333a; }
    .btn.run { background: #2f6a4e; border-color: #3d8462; color: #eafaf1; }
    .btn.run:hover { background: #377a5a; }

    .foot { border-top: 1px solid #2e2e34; padding: 10px 12px 12px; display: grid; gap: 8px; }
    .undo {
      display: flex; align-items: center; gap: 7px;
      font-size: 12.5px; color: #8f8f99;
      background: none; border: 0; padding: 4px 0; cursor: pointer; font: inherit;
      text-align: left;
    }
    .undo:hover { color: #e7e7ea; }
    .undo:disabled { opacity: .35; cursor: default; }
    .visited { font-size: 11px; color: #62626b; }

    .pill {
      position: fixed; left: 12px; bottom: 12px;
      display: none; align-items: center; gap: 7px;
      background: #232327; border: 1px solid #2e2e34; border-radius: 999px;
      padding: 6px 12px 6px 10px; font-size: 12px; color: #e7e7ea;
      cursor: pointer; z-index: 2147483001;
      box-shadow: 0 6px 20px rgba(0,0,0,.35);
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    }
    .show-pill .pill { display: flex; }
  `;

  function build() {
    var style = document.createElement('style');
    style.textContent = CSS;

    var wrap = document.createElement('div');
    wrap.className = 'wrap';
    wrap.innerHTML = [
      '<div class="head">',
      '  <span class="brand">DOORSTEP</span>',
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
      '<div class="card" id="dzCard">',
      '  <div class="kicker"><span class="dot waiting" style="width:6px;height:6px"></span> RUN THIS?</div>',
      '  <div class="cmd">move assets/*.png assets/img/</div>',
      '  <div class="note">inside @site · requested by this session</div>',
      '  <div class="btns"><button class="btn run" id="dzRun">Run</button><button class="btn" id="dzSkip">Skip</button></div>',
      '</div>',
      '<div class="foot">',
      '  <button class="undo" id="dzUndo" disabled>⟲ Undo last turn</button>',
      '  <div class="visited" id="dzVisited">demo data — nothing is connected yet</div>',
      '</div>',
      '<button class="pill" id="dzPill"><span class="dot waiting" id="dzPillDot"></span><span id="dzPillText">1 approval</span></button>'
    ].join('\n');

    var live = document.createElement('div');
    live.appendChild(style);
    live.appendChild(wrap);
    return live;
  }

  global.DoorstepPanel = { build: build };
})(window);
