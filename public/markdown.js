'use strict';
// A small Markdown reader for READMEs. It returns a tree of plain objects, never HTML: the
// dashboard builds DOM nodes from it with textContent, so nothing in a README can run.
// Relative links and images are resolved against the repo, like GitHub shows them
// (the URL handling follows ari's readme.ts). Raw HTML is dropped except <img> and <br>.
(function (root, factory) {
  const md = factory();
  if (typeof module === 'object' && module.exports) module.exports = md;
  else root.BlancheMarkdown = md;
})(this, () => {
  const SAFE_URL = /^https?:\/\/[^\s"'<>]+$/i;

  // Where relative paths point for a GitHub repo: images load raw, links open on github.com.
  function repoBases(repo) {
    if (!repo || !repo.owner || !repo.name) return { image: null, link: null };
    const ref = encodeURIComponent(repo.defaultBranch || 'HEAD');
    const o = encodeURIComponent(repo.owner);
    const n = encodeURIComponent(repo.name);
    return {
      image: `https://raw.githubusercontent.com/${o}/${n}/${ref}/`,
      link: `https://github.com/${o}/${n}/blob/${ref}/`,
    };
  }

  function resolveUrl(href, base, { image = false } = {}) {
    const raw = String(href || '').trim().replace(/^<|>$/g, '');
    if (!raw) return null;
    let url;
    if (/^https?:/i.test(raw)) url = raw;
    else if (raw.startsWith('#') || raw.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
    else if (!base) return null;
    else {
      try { url = new URL(raw.replace(/^\.\//, ''), base).href; } catch { return null; }
    }
    if (!SAFE_URL.test(url)) return null;
    // an image linked as a github.com page shows as a broken image: load the raw file instead
    if (image) {
      const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/i.exec(url);
      if (m) url = `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3].replace(/\?raw=true$/, '')}`;
    }
    return url;
  }

  // ---------- inline ----------
  // -> [{ t: 'text'|'code'|'strong'|'em'|'del'|'link'|'img'|'br', v?, c?, href?, src?, alt? }]
  function inline(text, bases, depth = 0) {
    const out = [];
    let buf = '';
    const flush = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = ''; } };
    const push = (node) => { flush(); out.push(node); };
    const nested = (s) => (depth > 6 ? [{ t: 'text', v: s }] : inline(s, bases, depth + 1));
    let i = 0;
    while (i < text.length) {
      const rest = text.slice(i);
      let m;
      if (rest[0] === '\\' && /[\\`*_{}[\]()#+\-.!~|<>]/.test(rest[1] || '')) { buf += rest[1]; i += 2; continue; }
      if ((m = /^(`+)([\s\S]*?[^`])\1(?!`)/.exec(rest))) { push({ t: 'code', v: m[2].trim() }); i += m[0].length; continue; }
      if ((m = /^!\[([^\]]*)\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+["'(][^)]*["')])?\s*\)/.exec(rest))) {
        const src = resolveUrl(m[2], bases.image, { image: true });
        if (src) push({ t: 'img', src, alt: m[1] }); else buf += m[1];
        i += m[0].length; continue;
      }
      if ((m = /^\[((?:[^\][]|\[[^\]]*\])*)\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+["'(][^)]*["')])?\s*\)/.exec(rest))) {
        const href = resolveUrl(m[2], bases.link);
        const kids = nested(m[1]);
        if (href) push({ t: 'link', href, c: kids }); else { flush(); out.push(...kids); }
        i += m[0].length; continue;
      }
      if ((m = /^<(https?:\/\/[^\s>]+)>/.exec(rest))) { push({ t: 'link', href: m[1], c: [{ t: 'text', v: m[1] }] }); i += m[0].length; continue; }
      if ((m = /^<img\b[^>]*>/i.exec(rest))) {
        const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(m[0]);
        const alt = /\balt\s*=\s*["']([^"']*)["']/i.exec(m[0]);
        const url = src && resolveUrl(src[1], bases.image, { image: true });
        if (url) push({ t: 'img', src: url, alt: alt ? alt[1] : '' });
        i += m[0].length; continue;
      }
      if ((m = /^<br\s*\/?>/i.exec(rest))) { push({ t: 'br' }); i += m[0].length; continue; }
      if ((m = /^<\/?[a-z][a-z0-9-]*\b[^>]*>/i.exec(rest))) { i += m[0].length; continue; }
      if ((m = /^(\*\*|__)(?=\S)([\s\S]*?\S)\1/.exec(rest))) { push({ t: 'strong', c: nested(m[2]) }); i += m[0].length; continue; }
      if ((m = /^~~(?=\S)([\s\S]*?\S)~~/.exec(rest))) { push({ t: 'del', c: nested(m[1]) }); i += m[0].length; continue; }
      if ((m = /^(\*|_)(?=\S)([\s\S]*?\S)\1(?![*_\w])/.exec(rest)) && !(m[1] === '_' && /\w$/.test(buf))) {
        push({ t: 'em', c: nested(m[2]) }); i += m[0].length; continue;
      }
      if ((m = /^https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/.exec(rest)) && !/\w$/.test(buf)) {
        push({ t: 'link', href: m[0], c: [{ t: 'text', v: m[0] }] }); i += m[0].length; continue;
      }
      buf += rest[0];
      i += 1;
    }
    flush();
    return out;
  }

  // ---------- blocks ----------
  // -> [{ t: 'h', level, c } | { t: 'p', c } | { t: 'code', lang, v } | { t: 'quote', c: blocks }
  //     | { t: 'list', ordered, start, items: [{ task: null|bool, c: blocks }] } | { t: 'hr' }
  //     | { t: 'table', head: [inline], rows: [[inline]] }]
  const LIST_ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])\s+(.*)$/;
  const isBlank = (l) => !l.trim();
  const isTableSep = (l) => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l) && l.includes('-');
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

  function blocks(src, bases, depth = 0) {
    const lines = src.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
    const out = [];
    let i = 0;
    const startsBlock = (l) => /^ {0,3}(#{1,6}\s|```|~~~|>|(\*\s*){3,}$|(-\s*){3,}$|(_\s*){3,}$)/.test(l) || LIST_ITEM.test(l);
    while (i < lines.length) {
      const line = lines[i];
      let m;
      if (isBlank(line)) { i++; continue; }
      if ((m = /^ {0,3}(```+|~~~+)\s*([\w+-]*)/.exec(line))) {
        const fence = m[1];
        const body = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++]);
        i++;
        out.push({ t: 'code', lang: m[2] || '', v: body.join('\n') });
        continue;
      }
      if ((m = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line))) {
        out.push({ t: 'h', level: m[1].length, c: inline(m[2], bases) });
        i++; continue;
      }
      if (/^ {0,3}((\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$/.test(line)) { out.push({ t: 'hr' }); i++; continue; }
      if (/^ {0,3}>/.test(line)) {
        const body = [];
        while (i < lines.length && !isBlank(lines[i]) && (/^ {0,3}>/.test(lines[i]) || !startsBlock(lines[i]))) {
          body.push(lines[i].replace(/^ {0,3}> ?/, ''));
          i++;
        }
        out.push({ t: 'quote', c: depth > 8 ? [] : blocks(body.join('\n'), bases, depth + 1) });
        continue;
      }
      if ((m = LIST_ITEM.exec(line))) {
        const ordered = /\d/.test(m[2]);
        const start = ordered ? parseInt(m[2], 10) : 1;
        const items = [];
        while (i < lines.length) {
          const im = LIST_ITEM.exec(lines[i]);
          if (!im || /\d/.test(im[2]) !== ordered) break;
          const indent = im[1].length + im[2].length + 1;
          const body = [im[3]];
          i++;
          while (i < lines.length) {
            const l = lines[i];
            if (isBlank(l)) {
              // a blank line only continues the item if indented text follows
              if (i + 1 < lines.length && /^\s{2,}\S/.test(lines[i + 1])) { body.push(''); i++; continue; }
              break;
            }
            if (/^\s{2,}/.test(l)) { body.push(l.slice(Math.min(indent, l.length - l.trimStart().length))); i++; continue; }
            if (LIST_ITEM.exec(l) || startsBlock(l)) break;
            body.push(l); i++; // lazy continuation
          }
          let task = null;
          const tm = /^\[([ xX])\]\s+/.exec(body[0]);
          if (tm) { task = tm[1] !== ' '; body[0] = body[0].slice(tm[0].length); }
          items.push({ task, c: depth > 8 ? [] : blocks(body.join('\n'), bases, depth + 1) });
          while (i < lines.length && isBlank(lines[i]) && i + 1 < lines.length && LIST_ITEM.test(lines[i + 1])) i++;
        }
        out.push({ t: 'list', ordered, start, items });
        continue;
      }
      if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const head = cells(line).map((c) => inline(c, bases));
        i += 2;
        const rows = [];
        while (i < lines.length && !isBlank(lines[i]) && lines[i].includes('|')) rows.push(cells(lines[i++]).map((c) => inline(c, bases)));
        out.push({ t: 'table', head, rows });
        continue;
      }
      const para = [];
      while (i < lines.length && !isBlank(lines[i]) && !(para.length && startsBlock(lines[i]))) {
        // setext heading: a line of === or --- under the text
        if (para.length && /^ {0,3}(=+|-+)\s*$/.test(lines[i])) {
          out.push({ t: 'h', level: lines[i].trim()[0] === '=' ? 1 : 2, c: inline(para.join('\n'), bases) });
          para.length = 0;
          i++;
          break;
        }
        para.push(lines[i].trim());
        i++;
      }
      if (para.length) {
        // hard breaks: two trailing spaces were trimmed above, so only a trailing backslash is kept
        const c = inline(para.join('\n').replace(/\\\n/g, ' '), bases).flatMap((n) => (n.t === 'text' && n.v.includes(' ')
          ? n.v.split(' ').flatMap((v, k) => (k ? [{ t: 'br' }, { t: 'text', v }] : [{ t: 'text', v }])) : [n]));
        if (c.length) out.push({ t: 'p', c });
      }
    }
    return out;
  }

  function parse(src, repo) {
    return blocks(String(src || '').slice(0, 200000), repoBases(repo));
  }

  return { parse, inline, resolveUrl, repoBases };
});
