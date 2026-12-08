/** Render the OAuth denial independently of the dashboard and without profile data. */
export function accessDenied(): Response {
  return new Response(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Access required · Nitro Cloud</title>
    <style>
      :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
      body { margin: 0; min-height: 100dvh; display: grid; place-items: center;
        background: light-dark(#f5f5f5, #171717); color: light-dark(#171717, #fafafa); }
      main { box-sizing: border-box; width: min(28rem, calc(100% - 2rem)); padding: clamp(1.25rem, 6vw, 2rem);
        border: 1px solid light-dark(#dedede, #3e3e3e); border-radius: 1rem;
        background: light-dark(#fff, #202020); }
      .brand { margin: 0 0 1.5rem; font-size: .875rem; font-weight: 650; }
      h1 { margin: 0; font-size: 1.625rem; line-height: 1.2; letter-spacing: -.025em; }
      p { margin: .75rem 0 1.5rem; line-height: 1.55; color: light-dark(#525252, #bdbdbd); }
      a { display: inline-flex; align-items: center; min-height: 2.75rem; box-sizing: border-box;
        border-radius: .5rem; padding: 0 .875rem; background: light-dark(#171717, #fafafa);
        color: light-dark(#fff, #171717); font-size: .875rem; font-weight: 650; text-decoration: none; }
      a:focus-visible { outline: 2px solid currentColor; outline-offset: -4px; }
    </style>
  </head>
  <body>
    <main>
      <p class="brand">Nitro Cloud</p>
      <h1>Access required</h1>
      <p>Ask this Nitro Cloud’s administrator to add your GitHub account. If you have access through another account, return to sign in again.</p>
      <a href="/login">Back to sign in</a>
    </main>
  </body>
</html>`, {
    status: 403,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      "referrer-policy": "no-referrer",
    },
  });
}
