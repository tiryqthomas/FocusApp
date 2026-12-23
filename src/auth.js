'use strict';
// Sign in with Apple through Supabase Auth. The browser returns to a local address.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { safeStorage, shell } = require('electron');

const PORT = 54545;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;

function readConfig(dirs) {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY) {
    return { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_ANON_KEY };
  }
  for (const dir of dirs) {
    try {
      const c = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
      if (c.supabaseUrl && c.supabaseAnonKey) return { url: c.supabaseUrl, key: c.supabaseAnonKey };
    } catch { /* not configured here */ }
  }
  return null;
}

// Session tokens are encrypted with the OS keychain when one is available.
function fileStorage(file) {
  const read = () => {
    try {
      const raw = fs.readFileSync(file);
      const text = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString();
      return JSON.parse(text);
    } catch { return {}; }
  };
  const write = (data) => {
    const text = JSON.stringify(data);
    fs.writeFileSync(file, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : text, { mode: 0o600 });
  };
  return {
    getItem: (k) => read()[k] ?? null,
    setItem: (k, v) => write({ ...read(), [k]: v }),
    removeItem: (k) => { const d = read(); delete d[k]; write(d); },
  };
}

function createAuth(config, dataDir) {
  if (!config) return null;
  const { createClient } = require('@supabase/supabase-js');
  fs.mkdirSync(dataDir, { recursive: true });
  const client = createClient(config.url, config.key, {
    auth: {
      flowType: 'pkce',
      storage: fileStorage(path.join(dataDir, 'session.bin')),
      detectSessionInUrl: false,
    },
  });
  let server = null;
  const close = () => { server?.close(); server = null; };

  async function user() {
    const { data } = await client.auth.getSession();
    return data.session?.user ?? null;
  }

  async function signIn() {
    close();
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'apple',
      options: { redirectTo: REDIRECT, skipBrowserRedirect: true },
    });
    if (error) throw error;
    const code = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { close(); reject(new Error('Sign-in timed out.')); }, 5 * 60_000);
      server = http.createServer((req, res) => {
        const url = new URL(req.url, REDIRECT);
        if (url.pathname !== '/callback') { res.writeHead(404).end(); return; }
        const value = url.searchParams.get('code');
        res.writeHead(200, { 'Content-Type': 'text/plain' })
          .end(value ? 'Signed in. You can close this tab.' : 'Sign-in failed. Return to Focus.');
        clearTimeout(timeout);
        close();
        if (value) resolve(value);
        else reject(new Error(url.searchParams.get('error_description') || 'Sign-in failed.'));
      });
      server.on('error', reject);
      server.listen(PORT, '127.0.0.1');
    });
    await shell.openExternal(data.url);
    const result = await client.auth.exchangeCodeForSession(await code);
    if (result.error) throw result.error;
    return result.data.user;
  }

  return { user, signIn, signOut: () => client.auth.signOut() };
}

module.exports = { readConfig, createAuth };
