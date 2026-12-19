import console from 'node:console';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { generateOpenApiDocument } from '../dist/swagger/openapi-document.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultOutputPath = path.resolve(
  scriptDir,
  '../../..',
  'docs/contracts/nest-openapi.snapshot.json',
);

function parseOutputPath(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out') {
      const next = argv[i + 1];
      if (!next) {
        throw new Error('Missing value for --out flag');
      }
      return path.resolve(process.cwd(), next);
    }
    if (arg.startsWith('--out=')) {
      const value = arg.slice('--out='.length);
      if (!value) {
        throw new Error('Missing value for --out flag');
      }
      return path.resolve(process.cwd(), value);
    }
  }
  return defaultOutputPath;
}

const outputPath = parseOutputPath(process.argv.slice(2));
const document = await generateOpenApiDocument();
await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
console.log(`Generated OpenAPI snapshot at ${outputPath}`);
