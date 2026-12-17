'use strict';

/**
 * Build / verification step (npm run build).
 * The project is plain JavaScript, so there is nothing to compile. Instead the
 * build checks that the application is ready to run:
 *   1. every .js file has valid syntax (node --check);
 *   2. the OpenAPI document parses and contains paths;
 *   3. all application modules load and every migration exports up/down.
 * It does not connect to any database.
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const FOLDERS = ['src', 'scripts', 'tests'];

function collectJsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return collectJsFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

function step(title, fn) {
  process.stdout.write(`- ${title} ... `);
  const result = fn();
  console.log(`OK${result ? ` (${result})` : ''}`);
}

try {
  console.log(`Building Real Estate Management API on Node.js ${process.version}`);

  step('Checking JavaScript syntax', () => {
    const files = FOLDERS.flatMap((folder) => collectJsFiles(path.join(ROOT, folder)));
    for (const file of files) execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    return `${files.length} files`;
  });

  step('Validating OpenAPI document', () => {
    const YAML = require('yaml');
    const spec = YAML.parse(fs.readFileSync(path.join(ROOT, 'src', 'docs', 'openapi.yaml'), 'utf8'));
    if (!spec.openapi || !spec.paths) throw new Error('openapi.yaml has no "openapi" or "paths" section');
    return `${Object.keys(spec.paths).length} paths`;
  });

  step('Loading application modules', () => {
    require(path.join(ROOT, 'src', 'app.js'));
    require(path.join(ROOT, 'src', 'container.js'));
    const dir = path.join(ROOT, 'src', 'db', 'migrations');
    const migrations = fs.readdirSync(dir).filter((file) => file.endsWith('.js'));
    for (const file of migrations) {
      const migration = require(path.join(dir, file));
      if (typeof migration.up !== 'function' || typeof migration.down !== 'function') {
        throw new Error(`Migration ${file} must export up() and down()`);
      }
    }
    return `${migrations.length} migrations`;
  });

  console.log('Build succeeded');
} catch (error) {
  console.log('FAILED');
  console.error(error.stderr ? error.stderr.toString() : error.message);
  process.exit(1);
}
