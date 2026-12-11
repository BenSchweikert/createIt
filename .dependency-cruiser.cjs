/**
 * Architecture rules for createIt. Run with `npm run lint:arch` (part of `npm test`).
 *
 *   core     – contracts and state; depends on nothing else in src
 *   kernel   – geometry (OpenCascade); depends on core types only
 *   worker   – geometry worker; depends on core and kernel
 *   ui-kit   – shared widgets for module dialogs; depends on core
 *   shell    – application frame; never imports modules, kernel or worker
 *   app      – bootstrap glue; may use everything
 *   modules  – features; only @core/api, @kernel/api (worker.ts), @ui/kit and their own folder
 */
module.exports = {
  forbidden: [
    {
      name: 'module-public-apis-only',
      comment: 'Modules may import @core/api, @kernel/api, @ui/kit, their own folder and npm packages only.',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: {
        path: '^src/',
        pathNot: ['^src/core/api/', '^src/kernel/api/', '^src/ui-kit/', '^src/modules/$1/'],
      },
    },
    {
      name: 'module-worker-no-ui',
      comment: 'worker.ts runs in the geometry worker: no React, no @core/api (it pulls in React), no @ui/kit.',
      severity: 'error',
      from: { path: '^src/modules/[^/]+/worker\\.ts$' },
      to: { path: ['^src/core/api/', '^src/ui-kit/', 'node_modules/(react|react-dom|react-i18next)/'] },
    },
    {
      name: 'core-independent',
      comment: 'The core must not depend on the other layers.',
      severity: 'error',
      from: { path: '^src/core/' },
      to: { path: '^src/(shell|app|modules|kernel|worker|ui-kit)/' },
    },
    {
      name: 'kernel-independent',
      severity: 'error',
      from: { path: '^src/kernel/' },
      to: { path: '^src/(shell|app|modules|worker|ui-kit)/' },
    },
    {
      name: 'worker-no-ui',
      severity: 'error',
      from: { path: '^src/worker/' },
      to: { path: '^src/(shell|app|ui-kit)/' },
    },
    {
      name: 'ui-kit-independent',
      severity: 'error',
      from: { path: '^src/ui-kit/' },
      to: { path: '^src/(shell|app|modules|kernel|worker)/' },
    },
    {
      name: 'shell-no-modules',
      comment: 'The shell renders what modules register; it never imports a module, the kernel or the worker.',
      severity: 'error',
      from: { path: '^src/shell/' },
      to: { path: '^src/(modules|kernel|worker)/' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
    exclude: { path: '\\.test\\.tsx?$' },
  },
};
