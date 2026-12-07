# Dialog Conventions

All renderer modal dialogs are built on the shared [dialog primitive](../src/renderer/src/components/AppDialog.tsx) and [dialog layout styles](../src/renderer/src/components/AppDialog.module.css). Feature modules must not render raw Mantine `Modal` instances with ad-hoc sizes, padding, or custom header and footer chrome.

## Purpose-Based Tiers

Dialog dimensions are chosen by interaction purpose rather than per-screen heuristics, using the variants defined in [AppDialog](../src/renderer/src/components/AppDialog.tsx):

- **Compact**: Simple confirmations, conflict prompts, and single-field inputs. Height fits the content within a bounded maximum so unexpected overflow (such as long conflict or usage lists) remains scrollable without displacing the header or action bar.
- **Panel**: Single-step task forms, pickers, and detail inspectors that need comfortable horizontal room for paths, identifiers, or structured metadata. Height fits the content within the standard panel cap.
- **Wizard**: Multi-step setup flows. Both width and height stay invariant across every step so transitioning forward, backward, or into inline sub-steps never shifts the frame, close button, or action bar.
- **Workspace**: Multi-section or tabbed dialogs such as application settings. Both width and height stay fixed so switching sections does not resize the window.

## Nesting Hierarchy

A dialog opened on top of another dialog must belong to a strictly smaller tier than its parent (`workspace` above `wizard` or `panel`, and `panel` above `compact`). Parent dialogs must remain visibly larger than child dialogs so layering stays legible without shrinking child dialogs into one-off sizes.

## Structural Anatomy and Scrolling

Dialogs use a three-region structure: a fixed header with a localized close-button label, a single bounded scrollable body, and an optional pinned footer bar for actions. Workspace dialogs supply their own internal split layout inside the dialog body and own scrolling per pane.

Content rendered inside the standard dialog body must not introduce redundant inner `max-height` scroll containers; the dialog body is the sole vertical scroll boundary so focus rings and scrollbars remain predictable.

## Footer Action Order

Footer actions align to the trailing edge in a consistent left-to-right order: step navigation (`Back`), dialog dismissal (`Cancel`), and primary commitment (`Save`, `Create`, or destructive confirmation). `Back` returns to the previous step within a flow, while `Cancel` dismisses the dialog. Read-only inspection dialogs omit the footer bar and rely on the header close control and Escape dismissal.
