// Isola os testes: banco local num arquivo temporário e sem Supabase,
// para `npm test` nunca mexer nos dados de desenvolvimento.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radio-friends-test-'));
process.env.LOCAL_DB_FILE = path.join(dir, 'db.json');
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.TOKEN_ENCRYPTION_KEY = '';

process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
