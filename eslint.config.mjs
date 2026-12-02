// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  // Agent worktrees (Claude Code, Cursor) live under .claude/ and bring
  // their own copy of the repo; lint the project once, not per worktree.
  { ignores: ['.claude/**'] },

  // JS files were linted with the bare `no-unused-vars`, so the leading
  // underscore that marks a deliberately unused binding, and the rest-sibling
  // idiom that drops a key from an object, both counted as errors there while
  // the TypeScript rule already allowed them. Same options, same convention.
  {
    files: ['**/*.js', '**/*.mjs'],
    rules: {
      'no-unused-vars': ['error', {
        args: 'after-used',
        argsIgnorePattern: '^_',
        ignoreRestSiblings: true,
        vars: 'all',
        varsIgnorePattern: '^_',
      }],
    },
  },

  // No `console.*` in server code and in app code that runs during the
  // server render (ECCdigital/tickets#1456): the server logs through pino
  // (`server/api/utils/logger.js`), app code does not log itself and hands
  // an error to its caller. Files that only run in the browser keep it, the
  // client bundle drops it (`dropConsole` in nuxt.config.js).
  {
    files: ['server/**', 'stores/**', 'app/**'],
    ignores: ['**/*.client.*', 'app/components/mobileKey/**'],
    rules: {
      'no-console': 'error',
    },
  },
)
