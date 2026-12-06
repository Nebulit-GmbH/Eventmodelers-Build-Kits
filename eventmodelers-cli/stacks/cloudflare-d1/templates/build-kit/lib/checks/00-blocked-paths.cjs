'use strict';

// Rejects a slice commit that touches shared infra which must never change from
// slice work: the package manifest/lockfiles (no new/changed dependencies), the
// Worker entry point and its Wrangler configuration. Slices register themselves
// in src/common/slices.ts and src/common/eventStore.ts instead (see 10-slice-scope).

const BLOCKED = [
  {
    pattern: /^(package(-lock)?\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|yarn\.lock|npm-shrinkwrap\.json)$/,
    reason: 'dependency/package manifest changes are not allowed from a slice commit',
  },
  {
    pattern: /^src\/index\.ts$/,
    reason: 'src/index.ts is the Worker entry point (shared infra) — register the slice in src/common/slices.ts instead',
  },
  {
    pattern: /^wrangler\.jsonc?$/,
    reason: 'wrangler.jsonc (bindings, Cron Trigger) is shared infra — never touched by slice work',
  },
];

module.exports = {
  name: 'blocked-paths',
  run(ctx) {
    const violations = [];
    for (const { path: p } of ctx.changes) {
      const hit = BLOCKED.find((b) => b.pattern.test(p));
      if (hit) violations.push({ path: p, reason: hit.reason });
    }
    return violations;
  },
};
