/**
 * Which CSS the prototype page loads — shared by prototype.mjs (platform) and the CLI's local build.
 * One page for all screens, so it loads everything they use. A screen has a framework (`cssFrameworks`)
 * and the stylesheet URLs entered under "Custom" in the HTML editor (`stylesheetUrls`); neither chosen = Bulma.
 */
const FRAMEWORKS = {
  bulma: '<link rel="stylesheet" href="/vendor/bulma-0.9.4.css" />',
  bulma1: '<link rel="stylesheet" href="/vendor/bulma-1.0.4.css" />',
  bootstrap: '<link rel="stylesheet" href="/vendor/bootstrap-5.3.3.css" />',
  tailwind: '<script src="/vendor/tailwind-play-3.4.16.js"></script>',
};
const isUrl = (entry) => /^https?:\/\//i.test(entry);

/**
 * The CSS of a node as the platform returns it: { cssFrameworks, stylesheetUrls? }. cssFrameworks: [] = never chosen, ['none'] = no
 * framework, which own stylesheets without a choice mean, too. stylesheetUrls is left out when empty, so the hash of a screen without any stays.
 */
export function screenCssOf(node, meta = {}) {
  const read = (key) => [meta[key], node.node?.data?.[key], node[key], node.data?.[key]].find(Array.isArray);
  const stylesheetUrls = (read('stylesheetUrls') ?? []).filter(isUrl);
  const chosen = read('cssFrameworks') ?? (stylesheetUrls.length ? [] : undefined);
  return { cssFrameworks: !chosen ? [] : chosen.length ? chosen : ['none'], ...(stylesheetUrls.length ? { stylesheetUrls } : {}) };
}

/**
 * { cssFrameworks, stylesheets, mixedFrameworks } for the page of these screens: the union of what they load.
 * The most used framework comes last, so it wins where two style the same class; the custom stylesheets follow all of them.
 */
export function pageCss(screens) {
  const votes = {};
  const urls = new Set();
  let shown = 0;
  for (const s of screens) {
    if (!s || !s.pages) continue;
    shown++;
    const css = (s.cssFrameworks || []).length ? s.cssFrameworks : ['bulma'];
    for (const id of css) if (FRAMEWORKS[id]) votes[id] = (votes[id] || 0) + 1;
    for (const url of s.stylesheetUrls || []) urls.add(url);
  }
  const cssFrameworks = shown ? Object.entries(votes).sort((a, b) => a[1] - b[1]).map(([id]) => id) : ['bulma'];
  return { cssFrameworks, stylesheets: [...urls], mixedFrameworks: cssFrameworks.length + (urls.size ? 1 : 0) > 1 };
}

/** The tags for the page's <head>. The platform strips stylesheets that aren't its own, so a custom one is only named; the player loads it. */
export function cssTags({ cssFrameworks = ['bulma'], stylesheets = [] }) {
  const escape = (s) => s.replace(/[&"<>]/g, (c) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c]);
  return [...cssFrameworks.map((id) => FRAMEWORKS[id]), ...stylesheets.map((url) => `<meta name="em-stylesheet" content="${escape(url)}" />`)].filter(Boolean).join('\n  ');
}
