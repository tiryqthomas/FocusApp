# Focus

Desktop focus timer (Electron) with a floating, always-on-top window.

```sh
npm install
npm start      # run
npm test       # logic tests
npm run dist   # installer (run on the target OS)
```

- The floating window shows the current task, timer and task list. It stays up when the main window is closed.
- `Cmd/Ctrl+Shift+F` shows or hides it; the menu bar icon has Quit.

## Sign in with Apple

Until configured, the app offers "Use on This Computer Only". To enable sign-in, enable the Apple provider in Supabase, add `http://127.0.0.1:54545/callback` to the redirect URLs, and create `config.json` here:

```json
{ "supabaseUrl": "https://YOUR-PROJECT.supabase.co", "supabaseAnonKey": "YOUR-ANON-KEY" }
```

Tasks are stored on this computer; Supabase sync is not built yet.
