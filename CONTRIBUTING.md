# Contributing to EnterpriseX ERP

## Git Governance & Branching Strategy
- `main`: Production-ready code. Protected branch. Requires 2 reviews.
- `develop`: Integration branch.
- `feature/*`: Specific module features.
- `fix/*`: Bug fixes.

## Commit Message Conventions
Follow Conventional Commits:
`feat(finance): implement double-entry journal balance validator`
`fix(inventory): prevent negative stock adjustments`
`test(p2p): add three-way matching workflow test`

## Strict Financial Rules
1. Never commit unbalanced journal entries (`SUM(debit) == SUM(credit)`).
2. Never modify posted journal entries; use reversal entries only.
3. All financial arithmetic must use `Decimal` with 4 decimal places.
