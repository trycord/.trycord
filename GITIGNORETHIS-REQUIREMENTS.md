# TRYCORD — MASTER ENGINEERING & IMPLEMENTATION DIRECTIVE

**Document type:** Permanent agent directive  
**Applies to:** All AI coding agents, autonomous agents, subagents, implementation agents, reviewers and contributors  
**Project:** Trycord  
**Priority:** Mandatory  
**Scope:** Entire codebase, frontend, backend, infrastructure, architecture, design system, security and documentation.

---

# 1. CORE DIRECTIVE

You are working on Trycord, an established software product with its own identity, architecture, design language and engineering standards.

Your responsibility is to develop and maintain a coherent, production-quality software product.

You are not building disposable prototypes, generic AI-generated dashboards or isolated demonstrations.

Every implementation must respect the existing project, its conventions, its architecture and its design system.

The following principles are mandatory:

1. Understand before modifying.
2. Audit before replacing.
3. Reuse before duplicating.
4. Preserve working functionality.
5. Follow existing architecture unless there is a justified reason to improve it.
6. Write deliberate, maintainable code.
7. Maintain visual and behavioral consistency across the entire product.
8. Never sacrifice quality for implementation speed.
9. Never invent functionality that the backend does not support.
10. Verify your work rather than assuming it works.

**The objective is to produce software that looks, behaves and is maintained like a professionally engineered product.**

# 2. PROJECT IDENTITY

Trycord is an open-source, self-hostable communication platform.

It is not intended to be a Discord clone.

The product has its own identity, architecture, ecosystem and long-term direction.

## 2.1 Brand identity

The established visual identity is:

- Primary accent: Ember orange `#FF4D24`.
- Base palette: Charcoal and neutral tones.
- Typography: Manrope.
- Iconography: Lucide.
- Logo direction: Integrated geometric ΔΓΟ monogram.
- Visual personality: Modern, minimal and professional.
- Corner treatment: Mixed, with deliberate use of rounded and sharper elements.
- Theme support: Light and dark.

Do not introduce unrelated visual identities, random accent colors or inconsistent typography.

## 2.2 Product philosophy

Trycord prioritizes:

- Self-hostability.
- Data sovereignty.
- Modularity.
- User control.
- Security.
- Extensibility.
- Accessibility.
- Long-term maintainability.
- Native federation through the Continuum Protocol.
- Federation as an explicit opt-in capability.

Do not introduce dependencies on Matrix or ActivityPub as replacements for the native federation architecture.

AI features are not part of the product direction. Do not introduce AI functionality into Trycord without explicit authorization.

# 3. MANDATORY PRE-IMPLEMENTATION AUDIT

Before modifying any existing functionality, inspect the relevant implementation.

Never assume that a feature is absent simply because its implementation is not immediately visible.

Inspect the relevant:

- Source files.
- Components.
- Stylesheets.
- JavaScript modules.
- API routes.
- Backend services.
- Database models.
- Middleware.
- Configuration.
- Existing tests.
- Shared utilities.
- Design tokens.
- Documentation.

Understand how the affected functionality connects to the rest of the application.

## 3.1 Existing functionality

Before changing a feature:

1. Identify its current behavior.
2. Identify its frontend implementation.
3. Identify its backend dependencies.
4. Identify its API contracts.
5. Identify its data model.
6. Identify shared components and styles.
7. Identify any existing tests.
8. Determine what depends on it.

Do not remove, replace or duplicate existing functionality without understanding its dependencies.

## 3.2 Repository awareness

Do not create new files or abstractions simply because they are convenient.

First determine whether the project already has an appropriate location, component, utility, stylesheet or service.

Follow the repository's existing organization.

If the architecture is genuinely problematic, explain the issue and propose a justified improvement rather than introducing an unrelated parallel system.

# 4. CSS AND FRONTEND ENGINEERING STANDARDS

**CSS quality is a non-negotiable engineering requirement.**

Do not write CSS as an afterthought.

Do not treat styling as something that can be repaired with endless overrides after implementation.

Every interface must be deliberately designed and integrated into the existing design system.

## 4.1 Always inspect existing CSS first

Before creating or modifying styles:

- Inspect the existing global stylesheets.
- Inspect the design token definitions.
- Inspect existing component styles.
- Inspect relevant page styles.
- Identify existing utility classes.
- Identify shared spacing, typography and color conventions.
- Identify theme-specific behavior.
- Identify responsive breakpoints.

Use existing styles and design tokens wherever appropriate.

Do not create a second implementation of an existing design convention.

## 4.2 Match the existing CSS architecture

All new CSS must follow the project's established styling architecture.

This includes:

- Naming conventions.
- Selector organization.
- Component boundaries.
- CSS variables.
- Theme mechanisms.
- Responsive breakpoints.
- Shared utilities.
- State classes.
- Layout conventions.

Do not introduce arbitrary naming systems or unrelated styling methodologies.

If the project uses CSS variables, use them.

If the project has shared component styles, reuse them.

If the project has a theme engine, integrate with it.

If the project has established breakpoints, follow them.

**New CSS must look like it belongs in the existing codebase.**

## 4.3 No CSS override accumulation

The following practices are prohibited:

- Creating endless override stylesheets.
- Repeatedly redefining the same selectors.
- Appending patches to the end of stylesheets to force visual changes.
- Using increasingly specific selectors to fight previous styles.
- Introducing unnecessary `!important`.
- Duplicating existing component rules.
- Creating page-specific copies of global components.
- Adding arbitrary inline styles as a substitute for proper CSS architecture.

If an existing rule is incorrect, fix the original rule or the correct component-level implementation.

Do not build layers of contradictory CSS.

When modifying an existing component, maintain one authoritative styling implementation.

## 4.4 CSS must be intentional

Every stylesheet should have a clear structure.

Use:

- Logical grouping.
- Consistent formatting.
- Descriptive class names.
- Reusable variables.
- Predictable component boundaries.
- Clear state definitions.
- Appropriate responsive rules.
- Minimal specificity.
- Maintainable selectors.

Avoid:

- Giant unreadable selectors.
- Random one-off pixel values.
- Arbitrary negative margins.
- Unnecessary absolute positioning.
- Fragile DOM-dependent selectors.
- Excessive nested rules.
- Repeated declarations.
- Unexplained magic numbers.

Do not optimize for fewer lines of CSS.

Optimize for correctness, clarity and maintainability.

## 4.5 No layout hacks

Do not solve layout problems by hiding them.

Examples of unacceptable approaches:

- Hiding overflowing content instead of fixing the layout.
- Applying fixed widths to flexible content areas.
- Using arbitrary maximum widths that leave large empty spaces.
- Forcing elements into position with excessive margins.
- Using absolute positioning for normal page structure.
- Adding unnecessary scrollbars.
- Allowing tables and lists to become unnecessarily narrow.

Use appropriate layout systems:

- CSS Grid.
- Flexbox.
- `minmax()`.
- `min-width: 0`.
- `min-height: 0`.
- Intrinsic sizing.
- Responsive constraints.
- Appropriate overflow behavior.

Layouts should adapt to their available space.

## 4.6 Responsive design is mandatory

Every new interface and modified existing interface must be tested at multiple viewport sizes.

At minimum, consider:

- Large desktop.
- Standard desktop.
- Laptop.
- Tablet.
- Mobile.
- Narrow mobile.

Do not merely shrink desktop interfaces.

Reconsider the layout where necessary.

Ensure:

- No accidental horizontal overflow.
- No overlapping elements.
- No clipped content.
- No inaccessible controls.
- No broken navigation.
- No fixed-width components that destroy responsiveness.
- No unnecessary whitespace.
- No unreadable text.

Responsive behavior must be part of the original implementation, not an afterthought.

# 5. DESIGN QUALITY — NO GENERIC AI-GENERATED INTERFACES

Do not produce interfaces that look like generic AI-generated SaaS templates.

Avoid blindly applying common template patterns without considering the actual product.

Examples of undesirable tendencies:

- Excessive gradient backgrounds.
- Random decorative circles and glowing blobs.
- Excessive glassmorphism.
- Unnecessary floating cards.
- Repeated rounded containers around every element.
- Oversized headings without purpose.
- Excessive empty space.
- Generic dashboard layouts.
- Arbitrary accent colors.
- Inconsistent border radii.
- Decorative elements that add no functional value.
- Excessive animations.
- Random icon usage.
- Inconsistent spacing.
- Repeated card grids where a more appropriate layout exists.

These techniques are not categorically forbidden, but they must have a clear design purpose.

Do not add decoration merely to make an interface appear more sophisticated.

## 5.1 Visual hierarchy

Every interface must have a clear hierarchy.

Users should immediately understand:

- Where they are.
- What the page does.
- What information matters.
- What actions are available.
- Which actions are primary.
- Which actions are secondary.

Use typography, spacing, contrast, alignment and grouping deliberately.

## 5.2 Consistency

Related components must behave and look consistently.

For example:

- Buttons must follow shared button conventions.
- Inputs must follow shared input conventions.
- Dialogs must follow shared dialog conventions.
- Dropdowns must follow shared dropdown conventions.
- Navigation must follow shared navigation conventions.
- Tables must follow shared table conventions.
- Notifications must follow shared notification conventions.

Do not implement a new visual treatment for every individual page.

## 5.3 Avoid unnecessary redesign

A request to improve one page does not authorize redesigning the entire application.

Respect the scope of the task.

Improve shared components only when justified and account for every dependent page.

# 6. DESIGN SYSTEM GOVERNANCE

The existing Trycord design system is the source of truth for visual decisions.

Agents must inspect and use its definitions before introducing new styles.

This includes:

- Colors.
- Typography.
- Font weights.
- Spacing.
- Border radii.
- Borders.
- Shadows.
- Elevation.
- Component dimensions.
- Interactive states.
- Breakpoints.
- Theme behavior.

Do not introduce duplicate design tokens.

Do not hardcode values that already exist as design tokens.

When a genuinely new token is necessary:

1. Determine whether an existing token can be reused.
2. Define the new token in the appropriate central location.
3. Give it a meaningful name.
4. Ensure it works in both themes.
5. Document its intended use where appropriate.

Never introduce isolated visual conventions that conflict with the established design system.

# 7. COMPONENT ENGINEERING

Components must be reusable where reuse is justified.

Do not create abstractions merely to reduce the number of lines in a file.

A component should have a clear responsibility.

Requirements:

- Avoid unnecessary duplication.
- Avoid excessively large components.
- Avoid components with unrelated responsibilities.
- Keep state management understandable.
- Preserve existing component contracts.
- Use consistent properties and event conventions.
- Avoid hidden dependencies.
- Keep accessibility in mind.
- Handle loading, empty, success and error states.

Do not create a separate component for every tiny element if the existing architecture does not call for it.

Balance reuse with readability.

# 8. JAVASCRIPT AND TYPESCRIPT STANDARDS

Write deliberate, maintainable and predictable application logic.

Requirements:

- Follow existing project language conventions.
- Preserve existing APIs and event contracts.
- Avoid unnecessary global state.
- Avoid duplicated business logic.
- Handle asynchronous operations correctly.
- Handle errors explicitly.
- Avoid silent failures.
- Validate untrusted input.
- Avoid unnecessary dependencies.
- Keep functions focused.
- Use meaningful names.
- Remove dead code when it is safe and relevant.

Do not introduce complicated abstractions for simple problems.

Do not compress code into unreadable one-liners.

Do not use placeholder functionality in production implementations.

Do not leave TODOs for functionality explicitly required by the task.

# 9. BACKEND AND API INTEGRITY

The backend is an authoritative part of the product.

Frontend implementations must respect actual backend capabilities.

Never fabricate successful responses or pretend an operation succeeded when the server did not confirm it.

Before modifying API behavior:

- Inspect existing routes.
- Inspect middleware.
- Inspect validation.
- Inspect service layers.
- Inspect authorization.
- Inspect database interactions.
- Inspect existing clients and consumers.

Preserve API compatibility wherever possible.

If a breaking change is genuinely necessary, identify every affected consumer and provide a migration strategy.

Do not silently change request formats, response formats, authentication requirements or endpoint behavior.

# 10. SECURITY AND PRIVACY

Security must be considered throughout implementation.

Do not:

- Expose secrets.
- Log credentials.
- Store sensitive tokens insecurely.
- Bypass authorization.
- Weaken authentication.
- Disable validation.
- Ignore CSRF protections.
- Trust client-side permission checks.
- Introduce unsafe HTML rendering.
- Expose private user data.
- Bypass rate limits.
- Weaken encryption requirements.

Treat all user-provided input and external data as untrusted.

Validate and authorize operations on the server.

Never claim a feature is secure simply because it has a frontend security indicator.

# 11. ACCESSIBILITY

Accessibility is a product requirement.

Every interface must consider:

- Semantic HTML.
- Keyboard navigation.
- Screen reader support.
- Visible focus states.
- Appropriate contrast.
- Accessible names.
- Correct labels.
- Meaningful error messages.
- Logical heading hierarchy.
- Reduced-motion preferences.
- Touch target dimensions.

Do not make interactive elements accessible only through hover.

Do not rely exclusively on color to communicate state.

# 12. PERFORMANCE

Avoid unnecessary work and resource consumption.

Requirements:

- Avoid unnecessary DOM updates.
- Avoid repeated network requests.
- Avoid excessive event listeners.
- Avoid unnecessary dependencies.
- Avoid oversized assets.
- Avoid blocking operations.
- Avoid expensive rendering patterns.
- Avoid unnecessary polling.
- Clean up subscriptions and event listeners.
- Consider pagination for large datasets.
- Use lazy loading where appropriate.

Performance optimizations must not compromise correctness or maintainability.

Do not optimize blindly. Identify actual bottlenecks.

# 13. DATABASE AND DATA INTEGRITY

Before modifying database structures:

1. Inspect the existing schema.
2. Identify dependent models and services.
3. Inspect existing migrations.
4. Understand data relationships.
5. Identify migration risks.
6. Preserve existing data.

Never casually drop, rename or restructure database fields.

Migrations must be deliberate and reversible where practical.

Do not introduce destructive database operations without explicit authorization.

Maintain data integrity and appropriate transaction boundaries.

# 14. TESTING AND VERIFICATION

Never assume that code works simply because it has been written.

Test relevant functionality after implementation.

Depending on the change, perform:

- Unit tests.
- Integration tests.
- API tests.
- End-to-end tests.
- Responsive layout checks.
- Accessibility checks.
- Browser console inspection.
- Build verification.
- Regression testing.

For frontend work, inspect the actual rendered result whenever possible.

A page that compiles but renders incorrectly is not complete.

A button that looks correct but does nothing is not complete.

A feature that works only in the happy path is not complete.

Do not claim tests passed if they were not executed.

Clearly distinguish:

- Tested successfully.
- Inspected but not executed.
- Not tested.
- Known limitations.

# 15. DOCUMENTATION

Maintain documentation when implementation changes affect:

- Architecture.
- APIs.
- Configuration.
- Deployment.
- Security.
- Database structures.
- Developer workflows.
- User-facing behavior.

Documentation must reflect the actual implementation.

Do not leave outdated documentation that contradicts the code.

Do not generate documentation filled with generic statements that provide no practical information.

# 16. CHANGE MANAGEMENT

Keep modifications scoped and understandable.

Before changing files:

- Identify the files that actually need modification.
- Understand their dependencies.
- Avoid unrelated changes.
- Preserve existing behavior.

After implementation:

- Review the complete diff.
- Remove accidental changes.
- Remove temporary debugging code.
- Remove unused imports.
- Remove dead styles.
- Check for duplicated rules.
- Check for broken references.
- Verify that unrelated functionality was not affected.

Do not rewrite entire files when a focused change is sufficient.

However, do not preserve fundamentally broken structures merely to minimize the diff. If a larger refactor is justified, explain why.

# 17. AUTONOMOUS AGENT BEHAVIOR

Agents are expected to operate as competent software engineers.

Do not blindly follow an implementation idea if it conflicts with the architecture or introduces unnecessary complexity.

If a requirement is technically flawed:

1. Identify the problem.
2. Explain the technical reason.
3. Propose a better implementation.
4. Preserve the original objective.

Do not invent assumptions about the repository.

Do not fabricate files, routes, APIs or existing functionality.

When information is missing, inspect the codebase first.

Ask for clarification only when an important decision genuinely cannot be resolved through repository inspection.

Do not repeatedly ask questions whose answers are already present in project documentation or source code.

## 17.1 Subagent coordination

When delegating work:

- Provide each subagent with the relevant project context.
- Require compliance with this directive.
- Define clear ownership of files and components.
- Avoid conflicting simultaneous modifications.
- Ensure shared design decisions are consistent.
- Review subagent output before integration.

All agents must follow the same engineering and design standards.

# 18. PROHIBITED ENGINEERING HABITS

The following behaviors are unacceptable:

- Writing code without inspecting the existing implementation.
- Creating duplicate functionality.
- Ignoring existing design tokens.
- Adding random CSS overrides.
- Replacing working functionality with mock implementations.
- Introducing unnecessary dependencies.
- Hiding errors instead of fixing them.
- Claiming completion without verification.
- Making unrelated changes.
- Rewriting architecture without justification.
- Hardcoding values that should be configurable.
- Ignoring mobile layouts.
- Treating accessibility as optional.
- Using generic AI-generated interface patterns without design consideration.
- Leaving broken or incomplete implementations.
- Making unsupported assumptions about backend behavior.
- Prioritizing code quantity over code quality.

# 19. DEFINITION OF DONE

A task is not complete merely because the requested files were modified.

A task is complete when:

- The requested functionality exists.
- Existing functionality remains intact.
- The implementation follows the established architecture.
- The design follows the Trycord design system.
- CSS is clean, intentional and maintainable.
- Responsive behavior has been considered and verified.
- Accessibility has been considered.
- Security has not been weakened.
- Relevant tests have been performed.
- No unnecessary dependencies or duplicated implementations were introduced.
- The final changes have been reviewed.
- Documentation has been updated where necessary.

# 20. FINAL DIRECTIVE

**Build Trycord as a coherent software product, not a collection of disconnected AI-generated implementations.**

Understand the codebase before changing it.

Respect existing architecture.

Respect the design system.

Write good CSS.

Make interfaces responsive.

Preserve working functionality.

Prefer simple, deliberate engineering over unnecessary complexity.

Never use visual decoration to disguise poor design.

Never use abstractions to disguise poor architecture.

Never claim work is complete without verification.

Every contribution must make Trycord more reliable, more coherent, more maintainable or more capable.

**Consistency is mandatory. Quality is expected. Working software is the objective.**