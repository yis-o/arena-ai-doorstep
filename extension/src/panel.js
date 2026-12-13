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

    .frame {
      position: fixed;
      left: 0; top: 0; bottom: 0;
      width: 260px;
      display: flex;
      flex-direction: column;
      background: #1c1c20;
      border-right: 1px solid #2e2e34;
      color: #e7e7ea;
      font: 13px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
      transition: opacity .12s ease, transform .12s ease;
      z-index: 2147483000;
    }
    .frame.hidden { opacity: 0; transform: translateX(-8px); pointer-events: none; }

    .head {
      display: flex; align-items: center; gap: 6px;
      padding: 9px 11px;
      border-bottom: 1px solid #26262b;
      -webkit-user-select: none; user-select: none;
    }
    .brand { font-size: 11px; font-weight: 700; letter-spacing: .09em; }
    .status { display: flex; align-items: center; gap: 5px; font-size: 10.5px; color: #8f8f99; margin-left: auto; }
    .dot { width: 6px; height: 6px; border-radius: 50%; background: #4bcf8f; flex: 0 0 auto; }
    .dot.idle { background: #62626b; }
    .dot.waiting { background: #e0a33e; }
    .dot.working { animation: dz-pulse 1.6s ease-in-out infinite; }
    @keyframes dz-pulse { 0%,100%{opacity:1} 50%{opacity:.35} }

    .grant {
      margin: 8px 8px 6px; padding: 6px 8px;
      background: #232327; border: 1px solid #2e2e34; border-radius: 6px;
      display: flex; align-items: center; gap: 6px; font-size: 12px;
      cursor: pointer; flex: 0 0 auto;
    }
    .grant:hover { border-color: #3d3d45; }
    .grant .chev { margin-left: auto; color: #62626b; font-size: 9px; }

    .tree { flex: 1; overflow-y: auto; padding: 2px 5px 8px; }
    .row {
      display: flex; align-items: center; gap: 6px;
      padding: 3px 7px; border-radius: 5px;
      font-size: 12px; white-space: nowrap;
    }
    .row:hover { background: #26262b; }
    .row .name { overflow: hidden; text-overflow: ellipsis; }
    .row .ico, .row .file { color: #8f8f99; flex: 0 0 auto; }
    .row.dim { color: #62626b; }
    .row.dim .file { color: #62626b; }
    .mark { margin-left: auto; flex: 0 0 auto; }
    .mark.changed { width: 5px; height: 5px; border-radius: 50%; background: #e08b3e; }
    .mark.locked { font-size: 9px; color: #e0a33e; }
    .t1 { padding-left: 7px; }
    .t2 { padding-left: 23px; }

    .card {
      margin: 0 8px 8px; padding: 9px 10px 10px;
      border: 1px solid #4a3a1c; background: #221d14; border-radius: 8px;
      flex: 0 0 auto;
    }
    .card[hidden] { display: none; }
    .kicker {
      font-size: 9.5px; letter-spacing: .09em; font-weight: 700;
      color: #e0a33e; display: flex; align-items: center; gap: 5px;
    }
    .cmd {
      font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
      font-size: 11.5px; line-height: 1.45; margin: 6px 0 2px;
      word-break: break-all; color: #f0e6d4;
    }
    .note { font-size: 10px; color: #a8967a; margin-bottom: 8px; }
    .btns { display: flex; gap: 5px; }
    .btn {
      font: inherit; font-size: 11.5px; padding: 4px 12px; border-radius: 6px;
      border: 1px solid #2e2e34; background: #2a2a30; color: #e7e7ea; cursor: pointer;
    }
    .btn:hover { background: #33333a; }
    .btn.run { background: #2f6a4e; border-color: #3d8462; color: #eafaf1; }
    .btn.run:hover { background: #377a5a; }

    .foot {
      border-top: 1px solid #26262b; padding: 7px 10px 9px;
      display: grid; gap: 5px; flex: 0 0 auto;
    }
    .undo {
      display: flex; align-items: center; gap: 6px;
      font-size: 11.5px; color: #8f8f99;
      background: none; border: 0; padding: 3px 0; cursor: pointer; font: inherit;
      text-align: left;
    }
    .undo:hover { color: #e7e7ea; }
    .undo:disabled { opacity: .35; cursor: default; }
    .visited { font-size: 10px; color: #62626b; line-height: 1.35; }

    .pill {
      position: fixed; left: 12px; bottom: 12px;
      display: none; align-items: center; gap: 6px;
      background: #232327; border: 1px solid #2e2e34; border-radius: 999px;
      padding: 5px 11px 5px 9px; font-size: 11.5px; color: #e7e7ea;
      cursor: pointer; z-index: 2147483001;
      box-shadow: 0 6px 20px rgba(0,0,0,.35);
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    }
    .show-pill .pill { display: flex; }

    /* ---------- debug overlay ---------- */
    .dbg {
      position: fixed; left: 0; right: 0; bottom: 0;
      max-height: 46vh; overflow: auto;
      background: #101013; border-top: 1px solid #2e2e34;
      font-family: ui-monospace, Consolas, monospace; font-size: 10.5px;
      color: #b9b9c4; padding: 10px 12px 46px; display: none;
      z-index: 2147483002;
    }
    .show-debug .dbg { display: block; }
    .dbg h4 { margin: 0 0 6px; font-size: 10.5px; color: #e7e7ea; letter-spacing: .06em; }
    .dbg table { border-collapse: collapse; width: 100%; max-width: 900px; }
    .dbg td { padding: 1px 10px 1px 0; vertical-align: top; white-space: nowrap; }
    .dbg td:first-child { color: #7d7d88; width: 92px; }
    .dbg .ok { color: #4bcf8f; }
    .dbg .bad { color: #e0a33e; }
    .dbg-close {
      position: fixed; right: 12px; bottom: 12px; z-index: 2147483003;
      display: none; font: inherit; font-size: 11px;
      background: #2a2a30; border: 1px solid #2e2e34; border-radius: 6px;
      color: #e7e7ea; padding: 5px 11px; cursor: pointer;
    }
    .show-debug .dbg-close { display: block; }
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
      '  <div class="kicker"><span class="dot waiting" style="width:5px;height:5px"></span> RUN THIS?</div>',
      '  <div class="cmd">move assets/*.png assets/img/</div>',
      '  <div class="note">inside @site · requested by this session</div>',
      '  <div class="btns"><button class="btn run" id="dzRun">Run</button><button class="btn" id="dzSkip">Skip</button></div>',
      '</div>',
      '<div class="foot">',
      '  <button class="undo" id="dzUndo" disabled>⟲ Undo last turn</button>',
      '  <div class="visited" id="dzVisited">demo data — nothing is connected yet</div>',
      '</div>'
    ].join('\n');

    var pill = document.createElement('button');
    pill.className = 'pill';
    pill.id = 'dzPill';
    pill.innerHTML = '<span class="dot waiting" id="dzPillDot"></span><span id="dzPillText">1 approval</span>';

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
    live.appendChild(dbg);
    live.appendChild(close);
    return live;
  }

  global.DoorstepPanel = { build: build };
})(window);
