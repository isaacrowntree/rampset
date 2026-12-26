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
    // read that it isn't to be indexed.
    return new Response(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${home}/sitemap.xml\n`, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
    });
  }
  if (pathname === "/sitemap.xml") {
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${home}/</loc></url>\n</urlset>\n`,
      { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } },
    );
  }
  return null;
}

/** Headers for a page: the one address of "/", and noindex for the rest. */
export function indexingHeaders(url: string, env: MoveEnv): Record<string, string> {
  const { origin, pathname } = new URL(url);
  return pathname === "/"
    ? { Link: `<${env.APP_ORIGIN ?? origin}/>; rel="canonical"` }
    : { "X-Robots-Tag": "noindex" };
}
