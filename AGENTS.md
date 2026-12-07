# TerraCommander

## Product Positioning

TerraCommander is a desktop file manager for local files, cloud accounts, and remote storage. Its product scope includes unified browsing, file operations, cross-provider transfers, folder synchronization, scheduled backups, cross-account search, sharing, encryption, and multiple accounts per provider. Target integrations include S3, FTP, SFTP, and WebDAV. This describes product direction; available features and protocols are determined by their implementations.

Implement features only when requested. Keep `README.md` empty unless explicitly instructed otherwise.

## Technology and Tooling

Use [package.json](package.json) and [package-lock.json](package-lock.json) as the source of truth for dependencies and versions. Follow `engines` and `packageManager` for the development environment. Use npm; do not use pnpm or Yarn.

- Use Electron, electron-vite, and strict TypeScript with ES Modules.
- Build renderer UI with React and Mantine. Use CSS Modules (`*.module.css`) for component styles and lucide-react for icons. Theme customization belongs in [theme.ts](src/renderer/src/app/theme.ts). Build all modal dialogs through [AppDialog](src/renderer/src/components/AppDialog.tsx) following [Dialog conventions](docs/dialog-conventions.md).
- Text selection is disabled globally in [global.css](src/renderer/src/styles/global.css) except for editable controls. When adding UI that displays text users may need to select or copy (such as paths, identifiers, version info, or error details), explicitly opt in with `user-select: text` in the component's CSS Module, and do not add redundant `user-select: none` rules elsewhere.
- Use the existing validation, persistence, logging, state, and testing libraries when applicable. Installed dependencies do not imply that a feature should be implemented.
- Use the repository's Oxlint and Oxfmt configuration for linting and formatting.

## Testing

Do not write UI unit tests. This applies to component rendering, DOM interactions, UI hooks, and native UI behavior. Unit tests may cover logic and data that can be exercised independently of the UI.

Do not compromise production design for testing convenience. Do not add test-only exports, hooks, parameters, options, fallback branches, single-implementation interfaces, or file splits that have no production need. Test through real production entry points and boundaries, using test-framework isolation (such as module mocks, fake timers, or temporary directories) rather than reshaping production code for test injection.

## Module Boundaries

- `src/main/`: Electron lifecycle, window security, menus, and entry wiring.
- `src/main/common/`: Provider-neutral backend primitives shared across main-process domains.
- `src/main/ipc/`: Sender validation, error wrapping, and IPC channel registrations.
- `src/main/services/`: Application-service ownership, lazy initialization, disposal, and domain services (`preferences/`, `storage/`, `tasks/`, `transfers/`).
- `src/main/tasks/`: Domain-neutral main-process task queue, conflict locking, and group coordination.
- `src/main/accounts/`: Provider-neutral account management and provider-owned authentication.
- `src/main/storage/`: Provider-neutral storage access and provider adapters.
- `src/preload/`: Restricted desktop APIs exposed through `contextBridge`.
- `src/shared/`: Serializable API contracts and communication channels shared across processes.
- `src/renderer/src/`: React UI, application theme, and renderer-owned state. Keep global styles minimal.

Keep `contextIsolation: true`, `sandbox: true`, and `nodeIntegration: false`. Implement system capabilities in the main process and expose specific methods through preload. Validate senders and input when adding IPC handlers.

Keep common account and storage layers independent of provider SDKs. Authentication and file operations remain separate responsibilities. Reading account metadata must not initialize provider integrations; credentials remain in the backend.

## Documentation

Keep documentation focused on design rationale, architectural boundaries, ownership, and long-term constraints. Do not document concrete implementation logic or implemented feature behavior, including UI interactions, execution flows, internal algorithms, parameter values, API inventories, registrations, or detailed file layouts. Code and tests are the source of truth for these details; link to them when needed instead of maintaining a prose copy. Do not add feature-status snapshots, completed implementation plans, or test inventories. Keep development setup and verification procedures in their dedicated development documents.

Each topic has one primary document; reference it rather than repeating its rules:

- [Account management](docs/account-management.md): Common account identity, persistence, credentials, and provider extension.
- [Storage abstraction](docs/storage-abstraction.md): Storage semantics, capabilities, streams, and upload recovery.
- [Lazy service initialization](docs/lazy-service-initialization.md): Shared initialization, cancellation, and disposal.
- [Google Drive accounts](docs/google-drive-accounts.md): Google-specific authorization and identity rules.
- [Google Drive development](docs/google-drive-development.md): Client configuration and smoke-test procedures.
- [Task queue](docs/task-queue.md): Session ownership, scheduling, conflicts, and UI integration.
- [Dialog conventions](docs/dialog-conventions.md): Modal tiers, invariant wizard geometry, nesting hierarchy, and dialog layout ownership.

Update the primary document only when a change affects a design decision, ownership boundary, long-term constraint, or documented development procedure. Adding or changing a feature or UI behavior does not by itself justify a documentation update. Keep temporary plans and historical delivery scope out of current architecture guidance.

## Changelog

Maintain user-facing release notes in `changelog/` rather than in architecture docs or a single monolithic changelog file:

- Record pending changes in [changelog/unreleased.md](changelog/unreleased.md) under `Breaking Changes`, `Added`, `Changed`, `Fixed`, or `Removed`.
- After completing any user-visible change — new features, meaningful UX or performance improvements, user-facing bug fixes, removals, or breaking changes — update [changelog/unreleased.md](changelog/unreleased.md) as part of the same task.
- Do not add entries for non-user-facing changes such as pure refactors, test-only additions, lint/format/type fixes, CI/workflow tweaks, `site/` updates, or documentation-only edits.
- Write concise, user-oriented single bullets describing what changed for the user (avoid internal symbol names or file paths). If a follow-up change refines an unreleased feature, update or consolidate the existing bullet instead of adding duplicate entries.
- When bumping `version` in [package.json](package.json), archive [changelog/unreleased.md](changelog/unreleased.md) to `changelog/v<version>.md` and reset `unreleased.md` via `npm run changelog:archive` in the same commit. Release builds read `changelog/v<version>.md` first, fall back to `changelog/unreleased.md`, and finally fall back to Git commit history.

## Development Commands

Use the scripts in [package.json](package.json) for command definitions:

```sh
npm ci                 # Install locked dependencies
npm run dev            # Start development
npm run check          # Run the repository checks
npm run build          # Build for production
npm run pack              # Create an unpacked application
npm run dist              # Create release packages for the current OS
npm run changelog:archive # Archive unreleased notes into changelog/v<version>.md
npm run release:notes     # Preview release notes for the current version
```

Documentation-only changes require formatting and reference checks, not a full build. For code changes, run checks appropriate to the affected functionality.
