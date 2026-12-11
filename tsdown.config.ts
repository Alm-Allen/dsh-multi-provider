import type { UserConfig } from 'tsdown'

const packageId = '@alm-allen/dsh-multi-provider'
const clientExternals = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-ui-slots',
  // A platform word: the shell seeds one instance into the frozen module table
  // (`PLATFORM_MODULES` in `@deepseek-ai/dsh-client-web`, present since at least
  // 0.2.2-rc.3), so this bundle must resolve it through the loader's `require`.
  // Bundling it would give this plugin its own Tooltip and its own copy of the
  // `--dsw-*` primitives — a second styling universe inside one page.
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-runtime/client',
]

const host: UserConfig = {
  name: packageId,
  // One host entry: this package is a provider plugin, not a bundle of agent
  // runtime extras, so there is no second loader row.
  entry: {
    index: 'src/index.ts',
  },
  outDir: 'lib',
  format: ['esm'],
  fixedExtension: false,
  platform: 'node',
  target: 'es2024',
  dts: false,
  clean: false,
  deps: {
    neverBundle: [
      '@deepseek-ai/cordis',
      '@deepseek-ai/dsh-host-webserver',
      '@deepseek-ai/dsh-attachment',
      '@deepseek-ai/dsh-llm',
    ],
  },
}

const client: UserConfig = {
  name: `${packageId}/client`,
  entry: { client: 'src/client/index.tsx' },
  outDir: 'lib',
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  dts: false,
  sourcemap: true,
  clean: false,
  deps: {
    neverBundle: clientExternals,
    alwaysBundle: (id: string) => clientExternals.includes(id) ? undefined : true,
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV ?? 'production'),
    'import.meta.env.MODE': JSON.stringify(process.env.NODE_ENV ?? 'production'),
    'import.meta.env': JSON.stringify({ MODE: process.env.NODE_ENV ?? 'production' }),
  },
  outputOptions: {
    entryFileNames: 'client.js',
    banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(packageId)}, factory: (require) => {`,
    footer: 'return module.exports; } });',
    intro: 'var module = { exports: {} }; var exports = module.exports;',
  },
}

export default [host, client]
