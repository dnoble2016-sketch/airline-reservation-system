# Codex CLI development log

**Status: to be completed by the student before submission.**

The assignment requires a log of the prompts given to Codex CLI during development, the changes it generated, the errors that appeared, the corrections made and the tests run. This file is a template. Fill it in only with what actually happened. If a tool other than Codex CLI was used for any stage, say so in the "Tool" column. Do not describe work that was not done, because you must be able to explain every line of the code.

Useful facts to cross-reference (all are recorded in the repository):

- Defects found and how they were fixed: `CHANGELOG.md`, `docs/Implementation_Report.docx` section 4, `docs/Test_and_Evaluation.docx` section 7.
- Saved test output for every stage: `evidence/alpha/`, `evidence/beta/`, `evidence/production/`.
- Git history and the tags `alpha`, `beta`, `production`: `git log --oneline --decorate`.

## How to fill in each entry

One row per working session or prompt group. Keep the prompt text as you typed it (shortened is fine, but not rewritten after the fact).

| # | Date | Tool | Prompt (as typed) | What was generated or changed (files) | Error or problem that appeared | Correction made | Test run and result |
|---|------|------|-------------------|---------------------------------------|--------------------------------|-----------------|---------------------|
| 1 |  |  |  |  |  |  |  |
| 2 |  |  |  |  |  |  |  |
| 3 |  |  |  |  |  |  |  |

Add rows as needed. Suggested grouping: database schema and seed data; server and authentication; search and booking; seat protection and transactions; beta security and promo codes; cancellation and My bookings; administrator pages; automated tests; accessibility and mobile; setup and README.

## Summary in your own words

(Two or three sentences: which tools you used for which stage, and what you changed by hand.)

## Code explanation (be ready to say these aloud)

Write one or two sentences for each, in your own words. The report `docs/Implementation_Report.docx` section 7 shows the code.

1. How `SELECT ... FOR UPDATE` and `UNIQUE (instance_id, active_seat_key)` together prevent two active allocations of one seat:
2. What happens to the five booking tables if the payment insert fails:
3. How `requireAdmin` separates customers from administrators:
4. Why a cancelled seat can be booked again:
5. Why fares are added in whole cents in the code (`lib/money.js`) and what the database column type is:
6. What the difference is between a flight and a flight instance:
