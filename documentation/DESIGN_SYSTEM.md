# Design System

**Status:** Initial standard\
**Applies to:** React + Next.js web applications\
**Primary audience:** Product designers, frontend engineers, QA, and AI
coding agents

------------------------------------------------------------------------

## 1. Purpose

This document defines the visual and interaction standards for the
application. It is the shared source of truth for colours, typography,
spacing, icons, components, layouts, accessibility, and responsive
behaviour.

The goals are to:

-   Make the product consistent across modules and teams.
-   Improve usability, readability, and accessibility.
-   Reduce one-off styling decisions and duplicated components.
-   Make implementation predictable for developers and AI coding agents.

### Core principles

1.  **Clarity over decoration:** Every visual element should help users
    understand information or take action.
2.  **Consistency over novelty:** Reuse established patterns before
    introducing new ones.
3.  **Accessible by default:** Design for keyboard, assistive
    technology, contrast, and varied abilities.
4.  **Semantic design:** Use tokens that describe purpose, not arbitrary
    colour values.
5.  **Progressive disclosure:** Show the information needed for the
    current task; reveal detail when useful.
6.  **Feedback for every action:** Users should understand whether an
    operation is loading, successful, blocked, or failed.
7.  **Responsive by design:** Core workflows must remain usable at
    supported viewport sizes.

------------------------------------------------------------------------

## 2. Technology and design conventions

Recommended frontend conventions:

  -----------------------------------------------------------------------
  Concern                             Standard
  ----------------------------------- -----------------------------------
  Framework                           React + Next.js

  Styling                             Tailwind CSS

  Component primitives                Radix UI where appropriate

  Component implementation            shadcn/ui as a starting point,
                                      customised to this system

  Icons                               Lucide React

  Font                                Inter (default)

  Forms                               React Hook Form + Zod

  Data tables                         TanStack Table

  Charts                              Recharts or an approved charting
                                      library

  Motion                              CSS transitions by default; Motion
                                      only for meaningful interactions

  Tokens                              CSS custom properties, mapped into
                                      Tailwind
  -----------------------------------------------------------------------

Do not add a second component or icon library without a clear technical
reason and team agreement.

------------------------------------------------------------------------

## 3. Colour system

### 3.1 Colour philosophy

Use a restrained, neutral-first palette suitable for enterprise and
data-heavy workflows. Brand colour should identify primary actions and
selected states, not fill every surface.

Starting palette:

  Token            Value       Purpose
  ---------------- ----------- ----------------------------------------
  Primary          `#2563EB`   Main actions, links, selected controls
  Primary hover    `#1D4ED8`   Hover state for primary actions
  Background       `#F8FAFC`   Application canvas
  Surface          `#FFFFFF`   Cards, dialogs, panels
  Text primary     `#0F172A`   Main content
  Text secondary   `#64748B`   Supporting content
  Border           `#E2E8F0`   Dividers and control borders
  Success          `#16A34A`   Successful state
  Warning          `#D97706`   Caution and pending attention
  Error            `#DC2626`   Validation and destructive states
  Info             `#0284C7`   Informational state

These are initial values. Validate contrast for actual
foreground/background combinations before release.

### 3.2 Semantic tokens

Components must use semantic tokens rather than raw HEX values.

``` css
:root {
  color-scheme: light;

  --color-primary: #2563eb;
  --color-primary-hover: #1d4ed8;
  --color-primary-foreground: #ffffff;

  --color-background: #f8fafc;
  --color-surface: #ffffff;
  --color-surface-muted: #f1f5f9;

  --color-text-primary: #0f172a;
  --color-text-secondary: #64748b;
  --color-text-disabled: #94a3b8;

  --color-border: #e2e8f0;
  --color-border-strong: #cbd5e1;

  --color-success: #16a34a;
  --color-warning: #d97706;
  --color-error: #dc2626;
  --color-info: #0284c7;
}
```

### 3.3 Usage rules

-   Use the background token for the page canvas and surface tokens for
    content containers.
-   Use primary colour for the main action in a logical area.
-   Use semantic colours only when the meaning is genuinely success,
    warning, error, or information.
-   Do not use colour as the only way to communicate status. Pair it
    with text, an icon, or another cue.
-   Avoid large saturated areas unless the design has a specific,
    approved purpose.
-   Do not invent a new shade inside a feature. Propose a token change
    instead.
-   Do not use colour to imply that a non-interactive element is
    clickable.

### 3.4 Dark theme

Dark theme must be implemented through semantic token overrides, not
per-component conditional colours. Do not introduce dark mode until
foreground, surface, border, hover, focus, and semantic state
combinations have been reviewed for contrast.

------------------------------------------------------------------------

## 4. Typography

### 4.1 Font family

Use **Inter** as the default application font. Use one primary font
family throughout the product unless a specific product requirement is
approved.

Recommended weights:

-   400: regular body text.
-   500: labels, buttons, and medium emphasis.
-   600: headings and important values.
-   700: rare high-emphasis cases.

Avoid using many weights on the same screen.

### 4.2 Type scale

  Role                    Size   Weight Typical use
  ----------------- ---------- -------- -------------------------------------
  Page title          24--30px      600 Main page heading
  Section heading     18--20px      600 Page sections
  Card heading            16px      600 Card titles
  Body                    14px      400 Standard interface text
  Compact body            13px      400 Dense tables and supporting content
  Label               13--14px      500 Form labels
  Caption                 12px      400 Metadata and helper text

Use a comfortable line-height: generally 1.4--1.6 for body content. Do
not reduce text size merely to fit more content; reconsider layout,
wrapping, or information hierarchy first.

### 4.3 Typography rules

-   Use sentence case for headings, labels, and buttons.
-   Avoid long passages in all caps.
-   Use tabular numerals for financial values, quantities, and aligned
    numeric tables.
-   Use consistent date, time, currency, and number formatting within a
    workflow.
-   Do not use font size alone to communicate hierarchy; combine size,
    weight, spacing, and contrast.

------------------------------------------------------------------------

## 5. Spacing and sizing

Use a 4px-based spacing scale. Prefer these values over arbitrary
spacing.

  Token          Value
  ------------ -------
  `space-1`        4px
  `space-2`        8px
  `space-3`       12px
  `space-4`       16px
  `space-5`       20px
  `space-6`       24px
  `space-8`       32px
  `space-10`      40px
  `space-12`      48px

### Layout defaults

  Element                Starting value
  ---------------------- ----------------
  Sidebar width          240--260px
  Header height          56--64px
  Main content padding   24--32px
  Card padding           16--24px
  Input height           40--44px
  Button height          36--40px
  Table row height       48--56px
  Compact table row      40--44px

These are defaults, not hard constraints. Use compact density only when
the workflow benefits from it and readability remains acceptable.

### Radius

Use a small, consistent radius scale:

-   Small controls: 6px.
-   Inputs and buttons: 6--8px.
-   Cards and panels: 8--12px.
-   Dialogs and larger overlays: 12px.

Avoid excessive pill-shaped controls unless the component is
intentionally a chip, tag, or segmented control.

------------------------------------------------------------------------

## 6. Iconography

### Standard library

Use **Lucide React** for interface icons.

``` tsx
import { Home, Users, FileText, Settings, Search } from "lucide-react";

<Home size={20} strokeWidth={1.8} />
```

### Icon sizing

  Context               Size
  --------------- ----------
  Sidebar           18--20px
  Button                16px
  Table action          16px
  Inline status     14--16px
  Empty state       32--48px

### Icon rules

-   Use a consistent outline style and stroke weight.
-   Prefer icons with familiar meanings.
-   Pair unfamiliar actions with visible text.
-   Icon-only buttons must have an accessible name and, where helpful, a
    tooltip.
-   Do not mix icon libraries or use emoji as interface icons.
-   Do not use an icon as the only indication of a destructive or
    irreversible action.

------------------------------------------------------------------------

## 7. Layout and page structure

### Application shell

A standard authenticated application should use a consistent shell:

1.  Primary navigation/sidebar.
2.  Top header for global actions and account controls.
3.  Main content region.
4.  Optional contextual panel where the workflow requires it.

### Page hierarchy

A typical page should follow this order:

1.  Breadcrumbs, if useful.
2.  Page title and short contextual description.
3.  Primary page action.
4.  Search, filters, and view controls.
5.  Main content such as a table, form, or dashboard.
6.  Pagination or secondary actions.

Do not force every page into the same structure when the user's task
requires a different layout.

### Cards and surfaces

-   Use cards to group related content, not to wrap every individual
    element.
-   Prefer whitespace and subtle borders over heavy shadows.
-   Avoid deeply nested cards.
-   Keep alignment and internal padding consistent.
-   Use elevation only when it communicates layering or interaction.

------------------------------------------------------------------------

## 8. Component standards

All shared components must have documented variants, sizes, states, and
accessibility behaviour.

### 8.1 Buttons

Approved variants:

-   **Primary:** Main action in a section.
-   **Secondary:** Supporting action.
-   **Outline:** Lower-emphasis action with a visible boundary.
-   **Ghost:** Low-emphasis action, often in toolbars.
-   **Destructive:** Delete or irreversible action.

Rules:

-   Keep one clear primary action per logical section where possible.
-   Use consistent height, radius, typography, and icon spacing.
-   Include loading, disabled, hover, active, and focus states.
-   Prevent duplicate submissions during loading.
-   Do not use destructive styling for ordinary navigation.

### 8.2 Forms and inputs

-   Always show persistent labels; placeholders are examples, not
    labels.
-   Indicate required fields clearly.
-   Explain validation errors next to the relevant field.
-   Preserve valid user input when validation fails.
-   Use helper text for format or eligibility requirements.
-   Associate labels and errors programmatically with their controls.
-   Group related fields and avoid unnecessarily long forms.
-   Use appropriate input types, autocomplete, and input modes.

### 8.3 Tables and data grids

Tables are a primary interface pattern for enterprise workflows.

-   Make column headers clear and distinguishable.
-   Align text columns left and numeric/currency columns right.
-   Use consistent row heights and subtle separators.
-   Keep date, number, and currency formats consistent.
-   Put row-specific actions in a predictable location.
-   Provide sorting and filtering when they help users find records.
-   Use pagination or virtualisation for large datasets as appropriate.
-   Support loading, empty, error, and populated states.
-   Avoid excessive status colours and unnecessary column density.
-   Preserve important context when navigating to a record and back.

### 8.4 Dialogs and confirmation

-   Use dialogs for focused tasks that require attention.
-   Use confirmation for destructive or difficult-to-reverse actions.
-   Explain the consequence of the action in plain language.
-   Provide clear cancel and confirm actions.
-   Prefer undo when it is safe and practical.
-   Ensure dialogs are keyboard accessible and manage focus correctly.

### 8.5 Feedback and notifications

Use the right feedback pattern:

-   Inline message: field-level or contextual validation.
-   Toast: brief confirmation or non-blocking operation result.
-   Banner: important page-level information.
-   Progress indicator: long-running work.
-   Dialog: decision that requires user attention.

Do not show a success message until the operation has actually
succeeded.

### 8.6 Status indicators

Status indicators must use consistent labels and semantic tokens.
Examples include Draft, Pending, In Review, Approved, Rejected, Failed,
and Completed. Confirm the actual business vocabulary with product
owners; do not invent statuses in the UI.

A status must remain understandable without colour.

------------------------------------------------------------------------

## 9. Interaction states

Every interactive component must define:

  State            Requirement
  ---------------- ---------------------------------------------
  Default          Clear resting appearance
  Hover            Subtle pointer feedback
  Focus-visible    Clear keyboard focus indicator
  Active/pressed   Indicates activation
  Disabled         Clearly unavailable and non-interactive
  Loading          Communicates work in progress
  Error            Explains what went wrong and how to recover
  Success          Confirms completion when appropriate

Do not remove browser focus outlines without replacing them with an
equally visible focus treatment.

Use transitions sparingly. Most interface transitions should be brief
and should respect reduced-motion preferences.

------------------------------------------------------------------------

## 10. Accessibility

Target **WCAG 2.2 AA**.

Minimum expectations:

-   Normal text contrast ratio of at least 4.5:1.
-   Large text contrast ratio of at least 3:1.
-   Meaningful non-text UI contrast generally at least 3:1.
-   All functionality available by keyboard.
-   Visible and unobscured focus indicators.
-   Correct labels, roles, names, and relationships.
-   Useful alternative text for meaningful images.
-   Decorative images hidden from assistive technology.
-   Errors described in text, not colour alone.
-   Touch targets designed generously; meet WCAG 2.2 target-size
    requirements or applicable exceptions.
-   Support browser zoom and reflow.
-   Respect `prefers-reduced-motion`.

Automated checks are useful but do not replace keyboard and
screen-reader testing.

------------------------------------------------------------------------

## 11. Responsive design

Design mobile and smaller screens as supported experiences, not merely
compressed desktop pages.

Suggested starting breakpoints:

  Name             Width
  ------------- --------
  Small            640px
  Medium           768px
  Large           1024px
  Extra large     1280px

Rules:

-   Use fluid widths and sensible maximum content widths.
-   Collapse navigation appropriately on small screens.
-   Do not allow page-level horizontal overflow.
-   Reflow forms and cards into a single column where needed.
-   For wide tables, choose a deliberate strategy: prioritised columns,
    responsive card view, or contained horizontal scrolling.
-   Keep primary actions discoverable.
-   Test at narrow widths and browser zoom levels.

Breakpoints are implementation defaults; component behaviour should be
driven by content and usability.

------------------------------------------------------------------------

## 12. Content and microcopy

-   Use plain, direct language.
-   Prefer action labels such as "Upload document" over vague labels
    such as "Submit".
-   Keep labels and button text concise and consistent.
-   Explain errors in terms of what happened and what the user can do
    next.
-   Avoid unexplained technical terms in customer-facing interfaces.
-   Use consistent terminology for the same business concept throughout
    the product.
-   Confirm business and regulatory terminology with the relevant domain
    owner.

------------------------------------------------------------------------

## 13. Frontend implementation rules

### Token usage

-   Use semantic CSS variables or approved Tailwind theme mappings.
-   Do not hardcode colours, spacing, radius, or typography values in
    feature components when a token exists.
-   Add or change tokens centrally.
-   Keep light and dark themes token-driven.

### Component reuse

-   Build shared primitives once and reuse them.
-   Feature-specific components may compose shared components.
-   Do not duplicate a shared component to make a minor visual change;
    extend it with a documented variant or composition.
-   Avoid creating abstractions for one-off elements unless reuse or
    complexity justifies them.

### Suggested structure

``` text
src/
├── styles/
│   ├── globals.css
│   ├── tokens.css
│   ├── typography.css
│   └── themes/
│       ├── light.css
│       └── dark.css
├── components/
│   ├── ui/
│   │   ├── button/
│   │   ├── input/
│   │   ├── select/
│   │   ├── dialog/
│   │   ├── table/
│   │   └── badge/
│   └── shared/
│       ├── page-header/
│       ├── data-table/
│       ├── empty-state/
│       └── loading-state/
└── features/
    ├── documents/
    ├── customers/
    └── loans/
```

This is a suggested structure. Follow the repository's existing
conventions where they are sound; do not reorganise the entire codebase
solely to match this example.

------------------------------------------------------------------------

## 14. Definition of done for a screen

Before a screen is considered complete, verify:

### Visual consistency

-   [ ] Uses approved colour and typography tokens.
-   [ ] Uses the spacing and radius scales.
-   [ ] Uses the approved icon library.
-   [ ] Aligns with established page and component patterns.

### Usability

-   [ ] The page purpose and primary action are clear.
-   [ ] Labels and instructions are understandable.
-   [ ] Loading, empty, error, and success states are handled where
    relevant.
-   [ ] Destructive actions have appropriate safeguards.
-   [ ] The interface gives feedback after user actions.

### Accessibility

-   [ ] Keyboard navigation works.
-   [ ] Focus indicators are visible.
-   [ ] Contrast has been checked.
-   [ ] Form controls have accessible labels.
-   [ ] Status is not communicated by colour alone.

### Responsive behaviour

-   [ ] Supported viewport sizes have been tested.
-   [ ] No unintended horizontal overflow occurs.
-   [ ] Tables, navigation, and forms remain usable on smaller screens.

### Engineering quality

-   [ ] Shared components are reused.
-   [ ] No unnecessary hardcoded design values are introduced.
-   [ ] No duplicate icon or component libraries are added.
-   [ ] Changes pass the project's lint, type-check, and test commands.

------------------------------------------------------------------------

## 15. Rules for AI coding agents

When generating or modifying UI code, AI coding agents must:

1.  Read this file before implementing UI changes.
2.  Inspect existing components and tokens before creating new ones.
3.  Reuse existing shared components and semantic tokens.
4.  Use Lucide React for icons.
5.  Follow the defined typography, spacing, colour, and radius
    standards.
6.  Implement relevant loading, empty, error, disabled, and success
    states.
7.  Preserve accessibility and responsive behaviour.
8.  Avoid introducing new design libraries without approval.
9.  Avoid arbitrary colours, inline styling, and one-off visual patterns
    when an approved token or component exists.
10. Update this document when an approved design-system standard
    changes.

If a requirement conflicts with an existing implementation, inspect the
codebase and explain the conflict rather than silently introducing a
second design convention.

------------------------------------------------------------------------

## 16. Governance and change management

This document is the initial design-system standard. Changes should be
intentional and reviewed.

For a proposed addition or change, document:

-   The problem being solved.
-   The proposed token, component, or pattern.
-   Where it will be used.
-   Accessibility and responsive implications.
-   Migration impact on existing screens.

Do not add tokens or component variants for a single isolated preference
without considering whether the pattern is reusable.

**Principle:** One product should feel like one coherent product,
regardless of which team, developer, or AI agent builds a screen.

