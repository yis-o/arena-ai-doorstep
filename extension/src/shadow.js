/* Doorstep — shadow root host.
 *
 * Everything the panel draws lives inside a CLOSED shadow root:
 *   - Arena's page CSS cannot restyle it
 *   - Arena's page scripts get no handle to read it or click it
 *
 * The host element is attached directly to <body>, never inside Arena's own
 * containers, because React will happily delete foreign nodes it did not create.
 */
(function (global) {
  'use strict';

  var HOST_ID = 'doorstep-host';
  var host = null;
  var root = null;

  function ensure() {
    // Already mounted and still in the document? Nothing to do.
    if (host && host.isConnected) return { host: host, root: root };

    // If it was ripped out, clear our stale references and re-attach.
    host = document.getElementById(HOST_ID);

    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      // Everything visual is inside the shadow root; the host itself is inert.
      host.style.cssText = [
        'all: initial',
        'position: fixed',
        'inset: 0 auto 0 0',
        'width: 0',
        'height: 0',
        'z-index: 2147483000'
      ].join(';');
      document.body.prepend(host);

      root = host.attachShadow({ mode: 'closed' });
      root.appendChild(global.DoorstepPanel.build());
      return { host: host, root: root };
    }

    // Host survived but we lost the shadow reference (page reload of our script).
    // A closed shadow root cannot be re-opened, so take it out and start clean.
    host.remove();
    return ensure();
  }

  function watch() {
    var observer = new MutationObserver(function () {
      if (!host || !host.isConnected) ensure();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  global.DoorstepShadow = {
    mount: function () {
      var out = ensure();
      watch();
      return out;
    }
  };
})(window);
