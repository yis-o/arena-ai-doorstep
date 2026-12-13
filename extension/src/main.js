/* Doorstep — entry point (step 2).
 *
 * Goals for this step, and nothing more:
 *   1. the panel appears on arena.ai and looks right
 *   2. it survives the page re-rendering
 *   3. the inspector tells us what the real DOM looks like
 *
 * No daemon, no native messaging, no tool calls. Not yet.
 */
(function () {
  'use strict';

  if (window.__doorstepLoaded) return;
  window.__doorstepLoaded = true;

  function log() {
    var args = Array.prototype.slice.call(arguments);
    args.unshift('%c[doorstep]', 'color:#4bcf8f;font-weight:700');
    console.log.apply(console, args);
  }

  function boot() {
    if (!document.body) return;

    var mounted = window.DoorstepShadow.mount();
    log('panel mounted');

    // Reach into the shadow root to wire the demo interactions.
    // (Page scripts cannot do this — the root is closed. We are inside the extension.)
    var root = mounted.root;
    var wrap = root.querySelector('.wrap');
    var card = root.getElementById('dzCard');
    var pill = root.getElementById('dzPill');
    var undo = root.getElementById('dzUndo');
    var kicker = root.getElementById('dzPillText');

    function hide(hidden) {
      wrap.classList.toggle('hidden', hidden);
      document.getElementById('doorstep-host').classList.toggle('show-pill', hidden);
    }

    root.getElementById('dzRun').addEventListener('click', function () {
      card.hidden = true;
      setTimeout(function () {
        undo.disabled = false;
        root.getElementById('dzVisited').textContent =
          'demo: 4 files would move · looked in Downloads, Pictures';
      }, 900);
    });

    root.getElementById('dzSkip').addEventListener('click', function () {
      card.hidden = true;
      root.getElementById('dzVisited').textContent = 'demo: skipped (nothing is connected yet)';
    });

    undo.addEventListener('click', function () {
      undo.disabled = true;
      root.getElementById('dzVisited').textContent = 'demo: reverted';
    });

    pill.addEventListener('click', function () { hide(false); });

    // Alt+Shift+D toggles. This is deliberately the "simulate Arena's sidebar
    // opening" control until we know how Arena actually opens it.
    document.addEventListener('keydown', function (e) {
      if (e.altKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
        hide(!wrap.classList.contains('hidden'));
      }
    });

    // Expose inspection to the console, and make it copyable in one command.
    window.__doorstep = {
      report: function () {
        var r = window.DoorstepInspector.report();
        console.log(r);
        return r;
      },
      copy: function () {
        var text = JSON.stringify(window.DoorstepInspector.report(), null, 2);
        if (navigator.clipboard) navigator.clipboard.writeText(text);
        console.log(text);
        return 'copied to clipboard';
      },
      panel: function () { return root; }
    };

    log('ready — run __doorstep.copy() in the console to send feedback');

    // Re-report when the page mutates a lot (i.e. Arena re-rendered).
    var lastAttached = true;
    setInterval(function () {
      var attached = !!document.getElementById('doorstep-host');
      if (attached !== lastAttached) {
        log(attached ? 're-attached after page re-render' : 'DETACHED — page removed our host');
        lastAttached = attached;
      }
    }, 1500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
