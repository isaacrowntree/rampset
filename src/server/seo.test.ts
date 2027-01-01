// @vitest-environment node
import { describe, it, expect } from "vitest";
import { crawlerResponse, indexingHeaders } from "./seo";

const NEW = "https://rampset.app";
const ENV = { APP_ORIGIN: NEW, PREVIOUS_ORIGIN: "https://old.example" };

describe("seo", () => {
  it("names one address for the landing page", () => {
    const canonical = { Link: `<${NEW}/>; rel="canonical", </llms.txt>; rel="describedby"; type="text/plain"` };
    expect(indexingHeaders(`${NEW}/?join=madcow`, ENV)).toEqual(canonical);
    expect(indexingHeaders("https://mine.example/", {})).toEqual({
      Link: '<https://mine.example/>; rel="canonical", </llms.txt>; rel="describedby"; type="text/plain"',
    });
  });

  it("keeps the app's own screens out of search", () => {
    for (const path of ["/history", "/settings", "/api/sync"]) {
      expect(indexingHeaders(NEW + path, ENV)).toEqual({ "X-Robots-Tag": "noindex" });
    }
  });

  it("points crawlers to a sitemap with the landing page in it", async () => {
    expect(await crawlerResponse(`${NEW}/robots.txt`, ENV)!.text()).toContain(`Sitemap: ${NEW}/sitemap.xml`);
    expect(await crawlerResponse(`${NEW}/sitemap.xml`, ENV)!.text()).toContain(`<loc>${NEW}/</loc>`);
  });

  it("tells AI assistants they may read it, and gives them a plain-text page", async () => {
    expect(await crawlerResponse(`${NEW}/robots.txt`, ENV)!.text()).toContain(
      "\nContent-Signal: search=yes, ai-input=yes, ai-train=yes\n",
    );
    const res = crawlerResponse("https://mine.example/llms.txt", {})!;
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await res.text()).toMatch(/^# Rampset\n\n> .*[\s\S]*\(https:\/\/mine\.example\/\)/);
  });

  it("sends http to https, but only where https is known to work", () => {
    const res = crawlerResponse("http://rampset.app/history?x=1", ENV)!;
    expect([res.status, res.headers.get("location")]).toEqual([301, `${NEW}/history?x=1`]);
    expect(crawlerResponse("http://localhost:8788/", ENV)).toBeNull();
    expect(crawlerResponse("http://nas.local/", {})).toBeNull();
    expect(crawlerResponse(`${NEW}/`, ENV)).toBeNull();
  });
});
