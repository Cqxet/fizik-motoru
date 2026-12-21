/**
 * Mimari kuralların otomatik denetimi (MASTER_PROMPT §1, §2.3, §15).
 *
 * Bu testler kodun davranışını değil, bağımlılık yapısını sınar:
 *  1. Hazır fizik / araç motorları hiçbir pakette bağımlılık olarak yer alamaz.
 *  2. Fizik çekirdeği hiçbir pakete bağımlı olamaz ve yalnızca kendi
 *     dosyalarını içe aktarabilir (Three.js, DOM, birim paketi dahil).
 *  3. Paketler arası bağımlılık yönü izin verilen grafiğe uymalıdır.
 *  4. Three.js yalnızca grafik istemcisinde kullanılabilir.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

interface PackageJson {
  name: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function listWorkspacePackages(): { dir: string; pkg: PackageJson }[] {
  const out: { dir: string; pkg: PackageJson }[] = [];
  for (const group of ['packages', 'tools']) {
    const groupDir = join(ROOT, group);
    for (const name of readdirSync(groupDir)) {
      const dir = join(groupDir, name);
      try {
        out.push({ dir, pkg: readJson<PackageJson>(join(dir, 'package.json')) });
      } catch {
        // package.json olmayan klasörler çalışma alanı paketi değildir.
      }
    }
  }
  return out;
}

function allDeps(pkg: PackageJson): string[] {
  return [
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
    ...Object.keys(pkg.peerDependencies ?? {}),
    ...Object.keys(pkg.optionalDependencies ?? {}),
  ];
}

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...listSourceFiles(full));
    else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry)) out.push(full);
  }
  return out;
}

/** import/export ... from '...', import('...'), require('...') ifadelerindeki modül adları. */
function importSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const patterns = [
    /\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const re of patterns) for (const m of source.matchAll(re)) if (m[1]) specs.push(m[1]);
  return specs;
}

const FORBIDDEN_PHYSICS_LIBS = [
  /^cannon(-es)?$/,
  /^@dimforge\/rapier/,
  /^ammo(\.js)?$/,
  /^ammojs/,
  /physx/i,
  /jolt/i,
  /^oimo/i,
  /^matter-js$/,
  /^@react-three\/(cannon|rapier)$/,
  /^@enable3d\//,
];

/** İzin verilen iç bağımlılıklar. Listede olmayan bir @ccs paketi eklemek bilinçli bir mimari karar gerektirir. */
const ALLOWED_INTERNAL_DEPS: Record<string, readonly string[]> = {
  '@ccs/physics-core': [],
  '@ccs/units': [],
  '@ccs/vehicle-data': ['@ccs/units', '@ccs/physics-core'],
  '@ccs/tuning-system': ['@ccs/vehicle-data', '@ccs/physics-core', '@ccs/units'],
  '@ccs/telemetry': ['@ccs/physics-core', '@ccs/units'],
  '@ccs/physics-tests': ['*'],
  '@ccs/game-client': ['@ccs/physics-core', '@ccs/units', '@ccs/vehicle-data', '@ccs/tuning-system', '@ccs/telemetry', '@ccs/dyno'],
  '@ccs/benchmark': ['@ccs/physics-core', '@ccs/units', '@ccs/vehicle-data', '@ccs/tuning-system', '@ccs/dyno'],
  '@ccs/dyno': ['@ccs/physics-core', '@ccs/units', '@ccs/vehicle-data'],
};

const THREE_ALLOWED = new Set(['@ccs/game-client']);

const packages = listWorkspacePackages();

describe('mimari kuralları', () => {
  it('çalışma alanı paketleri bulundu', () => {
    const names = packages.map((p) => p.pkg.name);
    expect(names).toContain('@ccs/physics-core');
    expect(names).toContain('@ccs/game-client');
  });

  it('hiçbir paket hazır fizik / araç motoru kütüphanesine bağımlı değil', () => {
    const rootPkg = readJson<PackageJson>(join(ROOT, 'package.json'));
    const offenders: string[] = [];
    for (const { pkg } of [...packages, { pkg: rootPkg }]) {
      for (const dep of allDeps(pkg)) {
        if (FORBIDDEN_PHYSICS_LIBS.some((re) => re.test(dep))) offenders.push(`${pkg.name} → ${dep}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('physics-core hiçbir pakete bağımlı değil', () => {
    const core = packages.find((p) => p.pkg.name === '@ccs/physics-core');
    expect(core).toBeDefined();
    expect(allDeps(core!.pkg)).toEqual([]);
  });

  it('physics-core kaynakları yalnızca göreli yollarla kendi dosyalarını içe aktarır', () => {
    const coreDir = join(ROOT, 'packages', 'physics-core');
    const srcDir = join(coreDir, 'src');
    const offenders: string[] = [];
    for (const file of listSourceFiles(srcDir)) {
      for (const spec of importSpecifiers(readFileSync(file, 'utf8'))) {
        const isRelative = spec.startsWith('./') || spec.startsWith('../');
        const insideSrc = isRelative && resolve(dirname(file), spec).startsWith(srcDir + sep);
        if (!insideSrc) {
          offenders.push(`${relative(ROOT, file)} → ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('physics-core tarayıcı tip kütüphanelerini (DOM) yüklemiyor', () => {
    const raw = readFileSync(join(ROOT, 'packages', 'physics-core', 'tsconfig.json'), 'utf8');
    // tsconfig yorum içerebilir; yalnızca lib ve types alanlarına bakıyoruz.
    const lib = /"lib"\s*:\s*\[([^\]]*)\]/.exec(raw)?.[1] ?? '';
    const types = /"types"\s*:\s*\[([^\]]*)\]/.exec(raw)?.[1] ?? '';
    expect(lib).not.toMatch(/dom/i);
    expect(lib).not.toMatch(/webworker/i);
    expect(types.trim()).toBe('');
  });

  it('iç bağımlılıklar izin verilen yönde', () => {
    const violations: string[] = [];
    for (const { pkg } of packages) {
      const allowed = ALLOWED_INTERNAL_DEPS[pkg.name];
      if (!allowed) {
        violations.push(`${pkg.name}: ALLOWED_INTERNAL_DEPS içinde tanımlı değil`);
        continue;
      }
      if (allowed.includes('*')) continue;
      for (const dep of allDeps(pkg).filter((d) => d.startsWith('@ccs/'))) {
        if (!allowed.includes(dep)) violations.push(`${pkg.name} → ${dep}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('Three.js yalnızca game-client içinde', () => {
    const offenders = packages
      .filter(({ pkg }) => !THREE_ALLOWED.has(pkg.name))
      .filter(({ pkg }) => allDeps(pkg).some((d) => d === 'three' || d === '@types/three'))
      .map(({ pkg }) => pkg.name);
    expect(offenders).toEqual([]);
  });
});

describe('importSpecifiers yardımcı fonksiyonu', () => {
  it('statik, dinamik, yan etkili ve require içe aktarmalarını bulur', () => {
    const src = [
      "import { a } from './a.ts';",
      "export * from '../b.ts';",
      "import 'three';",
      "const x = await import('cannon-es');",
      "const y = require('ammo.js');",
      "import type { T } from\n  '@ccs/units';",
    ].join('\n');
    expect(importSpecifiers(src).sort()).toEqual(
      ['./a.ts', '../b.ts', 'three', 'cannon-es', 'ammo.js', '@ccs/units'].sort(),
    );
  });
});
