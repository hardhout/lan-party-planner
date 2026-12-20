export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>This page didn't load</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font: 15px/1.5 system-ui, -apple-system, sans-serif; background: #fafafa; color: #111; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
      .card { max-width: 28rem; width: 100%; text-align: center; padding: 2rem; }
      h1 { font-size: 1.25rem; margin: 0 0 0.5rem; }
      p { color: #4b5563; margin: 0 0 1.5rem; }
      .actions { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; }
      a, button { padding: 0.5rem 1rem; border-radius: 0.375rem; font: inherit; cursor: pointer; text-decoration: none; border: 1px solid transparent; }
      .primary { background: #111; color: #fff; }
      .secondary { background: #fff; color: #111; border-color: #d1d5db; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>This page didn't load</h1>
      <p>Something went wrong on our end. You can try refreshing or head back home.</p>
      <div class="actions">
        <button class="primary" onclick="location.reload()">Try again</button>
        <a class="secondary" href="/">Go home</a>
      </div>
    </div>
  </body>
</html>`;
}

/** Shown when the installation has nowhere to keep its database, such as on a host without a writable disk. */
export function renderNoStoragePage(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>LAN Party Planner can't store its data here</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <style>
      body { font: 15px/1.6 system-ui, -apple-system, sans-serif; background: #0b0f14; color: #e6edf3; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
      .card { max-width: 34rem; width: 100%; padding: 2rem; border: 1px solid #263241; border-radius: 0.5rem; background: #111821; }
      h1 { font-size: 1.25rem; margin: 0 0 0.75rem; }
      p { color: #9fb0c3; margin: 0 0 0.75rem; }
      code { color: #b8f34a; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>LAN Party Planner can't store its data here</h1>
      <p>This app keeps everything in a database file inside its own installation, and this server has no place to save one.</p>
      <p>Install it with Docker or on TrueNAS as described in the README, and make sure the folder set as <code>DATA_DIR</code> can be written to.</p>
    </div>
  </body>
</html>`;
}
