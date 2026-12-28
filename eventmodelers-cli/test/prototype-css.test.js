import { test } from 'node:test';
import assert from 'node:assert/strict';
import { screenCssOf, cssTags, pageCss } from '../stacks/modeling-kit/templates/.claude/skills/prototype/assets/screen-css.mjs';

const screen = (...cssFrameworks) => ({ pages: ['<p>x</p>'], cssFrameworks });
const own = (...stylesheetUrls) => ({ ...screen('none'), stylesheetUrls });

test('reads the CSS choice where the platform returns it: node.node.data', () => {
  assert.deepEqual(screenCssOf({ node: { data: { cssFrameworks: ['bootstrap'], stylesheetUrls: [] } } }, {}), { cssFrameworks: ['bootstrap'] });
  assert.deepEqual(screenCssOf({ node: { data: { cssFrameworks: [] } } }, {}), { cssFrameworks: ['none'] });
  assert.deepEqual(screenCssOf({ node: { data: { stylesheetUrls: ['https://a.io/a.css'] } } }, {}), { cssFrameworks: ['none'], stylesheetUrls: ['https://a.io/a.css'] });
  assert.deepEqual(screenCssOf({ node: { data: { cssFrameworks: ['bulma'], stylesheetUrls: ['https://a.io/a.css'] } } }, {}), { cssFrameworks: ['bulma'], stylesheetUrls: ['https://a.io/a.css'] });
  assert.deepEqual(screenCssOf({ node: { data: {} } }, {}), { cssFrameworks: [] });
});

test('screens with custom stylesheets only: the page names them and loads no framework', () => {
  const css = pageCss([own('https://a.io/a.css?x=1&y=2', 'https://a.io/b.css'), own('https://a.io/b.css'), null, { pages: null }]);
  assert.deepEqual(css, { cssFrameworks: [], stylesheets: ['https://a.io/a.css?x=1&y=2', 'https://a.io/b.css'], mixedFrameworks: false });
  assert.equal(cssTags(css), '<meta name="em-stylesheet" content="https://a.io/a.css?x=1&amp;y=2" />\n  <meta name="em-stylesheet" content="https://a.io/b.css" />');
});

test('mixed screens: the page loads the union, the most used framework last, custom stylesheets after it', () => {
  const css = pageCss([screen('bootstrap'), screen('bootstrap'), screen(), own('https://a.io/a.css')]);
  assert.deepEqual(css, { cssFrameworks: ['bulma', 'bootstrap'], stylesheets: ['https://a.io/a.css'], mixedFrameworks: true });
  const tags = cssTags(css);
  assert.ok(tags.indexOf('bulma') < tags.indexOf('bootstrap') && tags.indexOf('bootstrap') < tags.indexOf('a.css'));
});

test('never chosen counts as Bulma, Custom without a URL as nothing', () => {
  assert.deepEqual(pageCss([screen()]).cssFrameworks, ['bulma']);
  assert.deepEqual(pageCss([]).cssFrameworks, ['bulma']);
  assert.equal(cssTags(pageCss([screen('none')])), '');
  assert.match(cssTags(pageCss([screen('tailwind')])), /tailwind-play/);
  assert.equal(cssTags(pageCss([screen('bulma1')])), '<link rel="stylesheet" href="/vendor/bulma-1.0.4.css" />');
});
