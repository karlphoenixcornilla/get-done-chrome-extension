# Agent Guidelines

Follow these rules for all planning, coding, documentation, and Git tasks.

## 1. ASD-STE100 Language

Write implementation plans, documentation, and technical specifications in ASD-STE100 (Simplified Technical English) style:

- Use short, clear sentences. Limit each sentence to one main idea.
- Use active voice and imperative verbs for steps and procedures (for example, `"Add a helper"` instead of `"A helper should be added"`).
- Use simple, common words instead of complex synonyms or idioms.
- Define technical names once and use the exact same name everywhere in the document.
- Use vertical numbered lists for ordered steps and bulleted lists for unordered items.
- State exact conditions, limits, file paths, and expected results.

## 2. Design Decision Questions

Ask the developer design questions along the way when requirements leave behavior, UI/UX, or edge cases open:

- Identify meaningful design choices before you write code or finalize a plan.
- Group related questions concisely and provide clear options with a recommended default when helpful.
- Do not guess on user-facing workflows, state transitions, business rules, or visual interactions when multiple valid designs exist.
- Record all confirmed decisions in the implementation plan before implementation.

## 3. Granular Commits Following Convention

Make small, logical commits that follow the repository's commit history (`git log`):

- Check recent commits with `git log -n 10 --oneline` before you commit.
- Use Conventional Commits format: `<type>: <lowercase imperative summary>` (for example, `feat: ...`, `fix: ...`, `refactor: ...`, `style: ...`, `docs: ...`).
- Keep the summary in the imperative mood, lowercase after the colon, and without a trailing period.
- Split work into granular, single-concern commits (for example, separate backend logic, UI components, configuration, tests, and documentation into distinct commits).
- Verify syntax and run checks before committing.
- Push to `origin` only when the developer asks you to push.

## 4. Idiomatic UI/UX and Golden Ratio Design

Follow idiomatic UI/UX patterns and golden ratio proportions across all designs, unless the developer states otherwise:

- Use standard, recognizable controls and icons (for example, an `×` icon button to close a tab or view, and a gear icon for settings).
- Scale typography, headings, and visual emphasis using golden ratio (`1.618`) proportions to establish clear information hierarchy.
- Apply golden ratio balance to layout proportions, container dimensions, and spacing across all surfaces.
- Keep interactions direct and minimal without redundant controls or extra steps.
