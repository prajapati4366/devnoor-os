# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## Phase 18A production backend foundation
See `docs/PHASE_18A_ARCHITECTURE.md`. The app remains in local mode by default; Phase 18A adds the isolated Supabase/PostgreSQL production foundation without mixing storage engines.

## Phase 18B — Authenticated Identity
In `VITE_DATA_MODE=supabase`, DEVNOOR OS now requires Supabase Auth email/password sign-in. The header identity is read-only and comes from the authenticated session plus `organization_members`; it is no longer an operator selector. Apply migrations `202607150001...` then `202607150002...` in order. Local mode remains available only as the Phase 17-compatible prototype runtime and shows a fixed `LOCAL PROTOTYPE` identity.
