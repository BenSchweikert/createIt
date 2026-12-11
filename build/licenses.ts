import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

interface LockPackage {
  version?: string;
  license?: string;
  dev?: boolean;
  devOptional?: boolean;
  optional?: boolean;
}

const FILE = 'third-party-licenses.txt';

/** Notes that the licence texts alone do not carry (LGPL: where the source is, how to replace it). */
const NOTES: Record<string, string> = {
  'replicad-opencascadejs':
    'OpenCascade (Open CASCADE Technology), compiled to WebAssembly. LGPL-2.1 with the Open CASCADE\n' +
    'exception. Source: https://github.com/sgenoud/replicad (packages/replicad-opencascadejs) and\n' +
    'https://dev.opencascade.org/. The library is the separate file assets/replicad_single-*.wasm\n' +
    '(with its JavaScript loader) and can be replaced by a modified build.',
  '@salusoft89/planegcs':
    "PlaneGCS, the 2D constraint solver of FreeCAD, compiled to WebAssembly. LGPL-2.0-or-later.\n" +
    'Source: https://github.com/Salusoft89/planegcs. The library is the separate file\n' +
    'assets/planegcs-*.wasm (with its JavaScript loader) and can be replaced by a modified build.',
};

function licenceText(dir: string): string {
  if (!existsSync(dir)) return '';
  const file = readdirSync(dir).find((name) => /^(licen[cs]e|copying)(\.|$)/i.test(name));
  return file ? readFileSync(join(dir, file), 'utf8').trim() : '';
}

/**
 * Writes `third-party-licenses.txt` into the build: every runtime dependency from the lock file
 * (dev and optional native packages excluded) with its licence text, plus the bundled fonts.
 * The web build, the Docker image and the desktop apps all ship it.
 */
export function licenses(root: string): Plugin {
  return {
    name: 'createit-licenses',
    apply: 'build',
    generateBundle() {
      const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')) as { packages: Record<string, LockPackage> };
      const sections: string[] = [];
      const entries = Object.entries(lock.packages)
        .filter(([path, info]) => path.startsWith('node_modules/') && !info.dev && !info.devOptional && !info.optional)
        .map(([path, info]) => ({ path, name: path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length), info }))
        .sort((a, b) => a.name.localeCompare(b.name));
      for (const { path, name, info } of entries) {
        const text = licenceText(join(root, path));
        const manifest = join(root, path, 'package.json');
        const licence = info.license ?? (existsSync(manifest) ? (JSON.parse(readFileSync(manifest, 'utf8')) as { license?: string }).license : undefined);
        sections.push(
          [`${name} ${info.version ?? ''} (${licence ?? 'see licence text'})`, NOTES[name], text || '(no licence file in the package)']
            .filter(Boolean)
            .join('\n\n'),
        );
      }
      sections.push(
        ['Liberation Sans (Regular, Bold) (OFL-1.1)', 'Used by the emboss feature.', readFileSync(join(root, 'src/modules/feature-emboss/fonts/OFL.txt'), 'utf8').trim()].join('\n\n'),
      );
      const rule = '-'.repeat(78);
      const source =
        'createIt includes the following third-party software.\n\n' + sections.map((section) => `${rule}\n${section}\n`).join('\n');
      this.emitFile({ type: 'asset', fileName: FILE, source });
    },
  };
}
