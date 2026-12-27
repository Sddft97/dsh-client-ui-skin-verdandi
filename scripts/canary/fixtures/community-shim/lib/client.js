/**
 * Zero-dependency canary fixture plugin (`@verdandi-canary/community-shim`).
 *
 * Reproduces the real-world DOM interference caused by community compatibility
 * shims (such as stamping legacy `data-pane` attributes onto modern DSH 0.2/0.3+
 * layout columns `_sidebarCol`, `_centerCol`, `_rightbarCol`) so the Verdandi
 * canary can verify anti-hijack isolation deterministically without fetching
 * volatile third-party npm bundles.
 */
var __verdandiCanaryShimFactory = (require) => {
  var module = { exports: {} };
  var exports = module.exports;
  Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

  const BODY_ATTR = 'data-canary-community-shim';
  const STAMP_ATTR = 'data-canary-shim-pane';
  const COLUMN_MAPPINGS = [
    ["[class*='_sidebarCol']", 'sidebar'],
    ["[class*='_centerCol']", 'conversation'],
    ["[class*='_rightbarCol']", 'details'],
  ];

  function apply(ctx) {
    const stamped = new Set();
    const body = document.body;
    const prevBodyAttr = body.getAttribute(BODY_ATTR);
    body.setAttribute(BODY_ATTR, '1');

    const sync = () => {
      for (const [selector, pane] of COLUMN_MAPPINGS) {
        for (const el of document.querySelectorAll(selector)) {
          if (el.getAttribute('data-pane') !== pane) {
            el.setAttribute('data-pane', pane);
          }
          el.setAttribute(STAMP_ATTR, pane);
          stamped.add(el);
        }
      }
    };

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    sync();

    if (typeof ctx?.effect === 'function') {
      ctx.effect(() => () => {
        observer.disconnect();
        for (const el of stamped) {
          if (el.getAttribute(STAMP_ATTR)) {
            el.removeAttribute('data-pane');
            el.removeAttribute(STAMP_ATTR);
          }
        }
        stamped.clear();
        if (prevBodyAttr === null) body.removeAttribute(BODY_ATTR);
        else body.setAttribute(BODY_ATTR, prevBodyAttr);
      }, 'verdandi-canary: community-shim');
    }
  }

  exports.apply = apply;
  return module.exports;
};

if (typeof window !== 'undefined' && window.__ModuleLoader__ && typeof window.__ModuleLoader__.load === 'function') {
  window.__ModuleLoader__.load({
    id: '@verdandi-canary/community-shim',
    factory: __verdandiCanaryShimFactory,
  });
}
