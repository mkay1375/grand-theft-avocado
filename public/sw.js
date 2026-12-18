// The city streams as you drive. Leave versioned assets and radio requests
// to the browser and only handle a failed launch of this game.
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  const { pathname } = new URL(event.request.url);
  const root = new URL(self.registration.scope).pathname;
  if (pathname !== root && pathname !== root + "index.html") return;

  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          `<!doctype html>
          <html lang="en">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>Grand Theft Avocado</title>
            <style>
              body { margin: 0; min-height: 100dvh; display: grid; place-items: center;
                text-align: center; background: #171c20; color: white; font: 1rem system-ui; }
              main { padding: 1rem; }
              a { display: inline-block; padding: 12px 24px; background: #ccfc54;
                color: #171c20; border-radius: 8px; font-weight: bold; text-decoration: none; }
            </style>
            <main>
              <h1>Grand Theft Avocado</h1>
              <p>Connect to the internet to load Tehran.</p>
              <a href="">Try again</a>
            </main>
          </html>`,
          { headers: { "Content-Type": "text/html; charset=utf-8" } },
        ),
    ),
  );
});
