import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * İnternetsiz çalışma: derlenen bütün dosyaları cihaza kaydeden servis çalışanını üretir.
 * Oyun tek sayfa ve birkaç dosya olduğu için ayrı bir pakete gerek yok.
 */
function offline(): Plugin {
  let out = 'dist';
  return {
    name: 'tipatip-offline',
    apply: 'build',
    configResolved(c) { out = c.build.outDir; },
    closeBundle() {
      const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
      const files = walk(out).filter((f) => !f.endsWith('sw.js')).sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(f));
      const urls = files.map((f) => `./${relative(out, f).replaceAll('\\', '/')}`);
      const sw = readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(urls));
      writeFileSync(join(out, 'sw.js'), sw);
    },
  };
}

export default defineConfig({ base: './', plugins: [offline()] });
