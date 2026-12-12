// An Emotion-like "speedy" style sheet: one empty <style data-emotion>, every
// rule added with CSSStyleSheet.insertRule, so the DOM never shows the CSS.
// Also a JSS/Lit-like constructed sheet adopted by the document. The host
// steps run on the themed page and on an untouched reference page alike.
(() => {
  let tag = null;
  const insert = (rule) => {
    if (!tag) {
      tag = document.createElement('style');
      tag.setAttribute('data-emotion', 'css');
      tag.setAttribute('data-s', '');
      tag.nonce = 'csSinJs01'; // as Emotion's CacheProvider passes it under a strict CSP
      document.head.append(tag);
    }
    tag.sheet.insertRule(rule, tag.sheet.cssRules.length);
  };
  insert('.css-1a2b{background-color:#2563eb;color:#ffffff;border:2px solid #1d4ed8;padding:6px 12px;font:14px/20px sans-serif}');
  insert('.css-9z8y{background-color:#dc2626;color:#ffffff;border:2px solid #b91c1c;padding:6px 12px;font:14px/20px sans-serif}');
  insert('.css-7m6n{color:#6b7280}');
  insert('@media (min-width:1px){.css-1a2b:hover{background-color:#1d4ed8}}');

  window.hostSteps = {
    /** A component mounts: its rule is inserted, then the element is committed. */
    mount() {
      insert('.css-4c5d{background-color:#2563eb;color:#ffffff;padding:6px 12px;font:14px/20px sans-serif}');
      const button = document.createElement('button');
      button.id = 'late';
      button.className = 'css-4c5d';
      button.textContent = 'Late (inserted after apply)';
      document.getElementById('app').append(button);
    },
    /** A prop changes: a new rule is inserted and only the class name swaps. */
    restyle() {
      insert('.css-8e9f{outline:3px solid #2563eb;color:#1d4ed8}');
      document.getElementById('muted').className = 'css-8e9f';
    },
    /** A constructed sheet is adopted (and later grows), as JSS or a design-system loader might. */
    adopt() {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('.adopted{border-bottom:4px solid #2563eb}');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      document.getElementById('early').classList.add('adopted');
      window.hostSteps.constructed = sheet;
    },
    grow() {
      window.hostSteps.constructed.insertRule('.grown{text-decoration:underline #2563eb}', 1);
      document.getElementById('danger').classList.add('grown');
    },
  };
})();
