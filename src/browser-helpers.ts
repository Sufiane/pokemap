import type { Page } from "puppeteer";

/**
 * Browser-side helpers, injected once per page load via evaluateOnNewDocument.
 * Inside any subsequent `page.evaluate` callback, reference helpers as
 * `window.__pokemap.<name>(...)`.
 *
 * We define them as a STRING (rather than a TS function we serialize) so the
 * helpers don't get mangled by tsx/esbuild's `__name` wrapping. The IIFE
 * guards against double-installation.
 */
const BROWSER_HELPERS_SRC = `
(function () {
  if (window.__pokemap) {
    return;
  }

  function isVisible(el) {
    var rect = el.getBoundingClientRect();

    if (rect.width <= 0 || rect.height <= 0) {
      return false;
    }

    var cs = getComputedStyle(el);

    return cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0";
  }

  function getText(el) {
    return ((el.textContent || "").trim()).replace(/\\s+/g, " ");
  }

  function getCheckedAttr(start) {
    var node = start;
    var depth = 0;

    while (node && depth < 10) {
      var v = node.getAttribute("aria-checked");

      if (v !== null) {
        return v;
      }

      node = node.parentElement;
      depth++;
    }

    return null;
  }

  function findClickableAncestor(start) {
    var node = start;
    var depth = 0;

    while (node && depth < 10) {
      var role = node.getAttribute("role") || "";
      var tag = node.tagName.toLowerCase();
      var matches =
        tag === "button" ||
        tag === "a" ||
        role === "button" ||
        role === "menuitem" ||
        role === "menuitemcheckbox" ||
        role === "option" ||
        role === "checkbox" ||
        role === "link" ||
        node.hasAttribute("aria-checked") ||
        node.onclick != null;

      if (matches) {
        return node;
      }

      node = node.parentElement;
      depth++;
    }

    return start;
  }

  var SAVE_HEADER_RE = /save in your lists|enregistrer dans|保存先/i;
  var NEW_LIST_PATTERNS = [
    /new list/i,
    /nouvelle liste/i,
    /neue liste/i,
    /nueva lista/i,
    /新しいリスト/,
    /새 목록/,
  ];

  function containerHasNewList(node) {
    var ctxt = getText(node);

    for (var j = 0; j < NEW_LIST_PATTERNS.length; j++) {
      if (NEW_LIST_PATTERNS[j].test(ctxt)) {
        return true;
      }
    }

    return false;
  }

  function findSaveDropdown() {
    var all = Array.from(document.querySelectorAll("*")).filter(isVisible);

    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      var txt = getText(el);

      if (txt.length > 80) {
        continue;
      }

      if (!SAVE_HEADER_RE.test(txt)) {
        continue;
      }

      var node = el;
      var depth = 0;

      while (node && depth < 12) {
        if (containerHasNewList(node)) {
          return node;
        }

        node = node.parentElement;
        depth++;
      }
    }

    return null;
  }

  function findSmallestStartingWith(root, needle) {
    var nodes = Array.from(root.querySelectorAll("*")).filter(isVisible);
    var best = null;
    var bestLen = Infinity;

    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var txt = getText(el);

      if (!txt.startsWith(needle)) {
        continue;
      }

      if (txt.length < bestLen && txt.length < 200) {
        best = el;
        bestLen = txt.length;
      }
    }

    return best;
  }

  function isMenuOpen() {
    var all = Array.from(document.querySelectorAll("*")).filter(isVisible);

    for (var i = 0; i < all.length; i++) {
      var txt = getText(all[i]);

      if (txt.length > 200) {
        continue;
      }

      if (SAVE_HEADER_RE.test(txt) && txt.length < 60) {
        return true;
      }

      for (var j = 0; j < NEW_LIST_PATTERNS.length; j++) {
        if (NEW_LIST_PATTERNS[j].test(txt) && txt.length < 40) {
          return true;
        }
      }
    }

    return false;
  }

  window.__pokemap = {
    isVisible: isVisible,
    getText: getText,
    getCheckedAttr: getCheckedAttr,
    findClickableAncestor: findClickableAncestor,
    findSaveDropdown: findSaveDropdown,
    findSmallestStartingWith: findSmallestStartingWith,
    isMenuOpen: isMenuOpen,
  };
})();
`;

/**
 * Also inject a tiny shim for the __name helper that tsx/esbuild emits in
 * compiled evaluate callbacks. Without this, every evaluate fails with
 * "ReferenceError: __name is not defined".
 */
const NAME_SHIM_SRC = `
(function () {
  if (typeof window.__name !== "undefined") {
    return;
  }

  window.__name = function (target, value) {
    try {
      Object.defineProperty(target, "name", { value: value, configurable: true });
    } catch (e) {
      /* non-configurable name property — ignore */
    }

    return target;
  };
})();
`;

export async function installBrowserHelpers(page: Page): Promise<void> {
  await page.evaluateOnNewDocument(NAME_SHIM_SRC);
  await page.evaluateOnNewDocument(BROWSER_HELPERS_SRC);
}

/** Type augmentation so TS knows about window.__pokemap inside page.evaluate. */
declare global {
  interface PokemapHelpers {
    isVisible(el: HTMLElement): boolean;
    getText(el: HTMLElement): string;
    getCheckedAttr(start: HTMLElement): string | null;
    findClickableAncestor(start: HTMLElement): HTMLElement;
    findSaveDropdown(): HTMLElement | null;
    findSmallestStartingWith(root: HTMLElement | Document, needle: string): HTMLElement | null;
    isMenuOpen(): boolean;
  }
  interface Window {
    __pokemap: PokemapHelpers;
    __name?: (target: unknown, value: string) => unknown;
  }
}
