---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-25-skill-catalog-when-to-use

English | [中文](2026-12-25-skill-catalog-when-to-use.zh.md)

## Summary

Adds an optional whenToUse hint to skill-catalog message entries.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-25-skill-catalog-when-to-use
baseline: false
changes:
  - root: "event:agent/inbox/spliced"
    previous: "2026-11-25-latest-reminder-source"
    after: "3a6b39e53bbd2a69f70d95acbeee4fa6817d04fea0f175e15d20dfee75177801"
    decision: same-version
  - root: "event:developer/message"
    previous: "2026-11-25-latest-reminder-source"
    after: "1e692ce1a2588fdb5cdd9edf67c1ce1d465d0bd57e8cc9635029e6915db88ad1"
    decision: same-version
  - root: "event:session/title-llm-request"
    previous: "2026-11-25-latest-reminder-source"
    after: "cacfd3b3f285b32236a1464eae5e5a19ad891a93fa48e28812be9492d5b5cf92"
    decision: same-version
  - root: "event:user/message"
    previous: "2026-11-25-latest-reminder-source"
    after: "08956b794584361e7b1e7e02d36b8257668c97fa33f55d5692e7611df8a777ba"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

Existing records remain valid: whenToUse is optional, readers treat a missing value as no hint, and the catalog digest keeps the earlier two-field form for entries without it. Producers write the hint only when a skill defines one.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/skill/tool-skill/tests/tool-skill.spec.ts: 43 tests passed.

<a id="dev-note"></a>
## Dev Note

None.
