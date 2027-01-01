/** What search engines are told. One page is for them, "/"; the rest is the
 * app, which has nothing to show without an account.
 *
 * Done here rather than in the pages because it depends on the address: a
 * self-host is its own site. */

import type { MoveEnv } from "./moved";

/** Requests answered before the app sees them, or null. */
export function crawlerResponse(url: string, env: MoveEnv): Response | null {
  const { protocol, host, origin, pathname, search } = new URL(url);
  const home = env.APP_ORIGIN ?? origin;

  // A second copy of every page. Only at an address we know is served over
  // https: a self-host on a home network may not be.
  if (protocol === "http:" && env.APP_ORIGIN === `https://${host}`) {
    return Response.redirect(`https://${host}${pathname}${search}`, 301);
  }
  if (pathname === "/robots.txt") {
    // Nothing is disallowed but the API: a crawler has to fetch a page to
    // read that it isn't to be indexed. Content-Signal says AI assistants may
    // read and quote it too (contentsignals.org).
    return new Response(`User-agent: *\nAllow: /\nDisallow: /api/\nContent-Signal: search=yes, ai-input=yes, ai-train=yes\n\nSitemap: ${home}/sitemap.xml\n`, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
    });
  }
  if (pathname === "/sitemap.xml") {
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${home}/</loc></url>\n</urlset>\n`,
      { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } },
    );
  }
  if (pathname === "/llms.txt") {
    return new Response(llmsTxt(home), {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
    });
  }
  return null;
}

/** The landing page in plain text, for AI assistants (llmstxt.org). Says only
 * what Landing.tsx and the README say: change them together. */
function llmsTxt(home: string): string {
  return `# Rampset

> A free, open-source workout log for barbell training. It runs StrongLifts-style 5x5, Madcow 5x5 or your own routine, and works out your next weight and the plates to load.

Rampset is a web app that works offline. Open it in a browser on iPhone, Android or a computer, and add it to the home screen to use it like any other app. There are no ads, no subscription and no password: an account is a passkey (Face ID or a fingerprint).

## Programs

- StrongLifts 5x5: for starting out, or starting again. Two alternating workouts, three days a week. Weight goes up each session when you get all your reps. Plus, Lite, Mini, Ultra and Ultra Max versions are included.
- Madcow 5x5: for when adding weight every session stops working. A heavy, a light and an intensity day, with weight going up every week.
- Make your own: any days, any exercises. Each set starts from what you did last time.

You can switch program at any time and keep your history.

## What it does

- Works with no signal: the whole workout runs on the phone and syncs when it's back online
- Rest timer that starts when you log a set
- Warm-up sets from the empty bar to the working weight, with the plates for each step
- Drops the weight 10% after missed reps at the same weight three times
- Top sets, estimated one-rep max and volume for every lift, with personal bests marked
- Imports workouts from a StrongLifts or Strong export
- Exports everything as a file, and deletes the account on request

## Good to know

- Price: free
- Weights are in kilograms
- Licence: MIT. You can run your own copy on Cloudflare
- Independent: not affiliated with or endorsed by StrongLifts or Madcow

## Links

- [Rampset](${home}/): the app
- [How it works](https://isaacrowntree.github.io/rampset/): the guide
- [Run your own copy](https://isaacrowntree.github.io/rampset/#self-host)
- [Source code](https://github.com/isaacrowntree/rampset)
`;
}

/** Headers for a page: the one address of "/" and its plain-text version, and noindex for the rest. */
export function indexingHeaders(url: string, env: MoveEnv): Record<string, string> {
  const { origin, pathname } = new URL(url);
  return pathname === "/"
    ? { Link: `<${env.APP_ORIGIN ?? origin}/>; rel="canonical", </llms.txt>; rel="describedby"; type="text/plain"` }
    : { "X-Robots-Tag": "noindex" };
}
