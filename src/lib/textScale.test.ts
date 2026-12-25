import { afterEach, describe, expect, it, vi } from "vitest";
import { TEXT_SCALE_SCRIPT } from "./textScale";

const root = document.documentElement;

/** Boot the script on a phone whose system font measures `px`. `size` can
 * change it later, the way Settings does while the app is in the background. */
function boot({ ios, px }: { ios: boolean; px: number }) {
  let current = px;
  const fonts: string[] = [];
  vi.stubGlobal("CSS", { supports: (p: string) => ios && p === "-webkit-touch-callout" });
  vi.stubGlobal("getComputedStyle", (el: HTMLElement) => {
    fonts.push(el.getAttribute("style") ?? "");
    return { fontSize: `${current}px` };
  });
  new Function(TEXT_SCALE_SCRIPT)();
  return { fonts, size: (n: number) => (current = n) };
}
const scale = () => root.style.getPropertyValue("--text-scale");

afterEach(() => {
  vi.unstubAllGlobals();
  root.removeAttribute("style");
  delete root.dataset.textSize;
});

describe("text scale", () => {
  it.each([
    ["iPhone default", true, 17, "1", undefined],
    ["iPhone smallest", true, 14, "0.824", "small"],
    ["iPhone XXL", true, 21, "1.235", "large"],
    ["iPhone largest accessibility size", true, 53, "3.118", "large"],
    ["browser default", false, 16, "1", undefined],
    ["browser font size raised", false, 20, "1.25", "large"],
  ])("%s", (_, ios, px, expected, size) => {
    boot({ ios, px });
    expect(scale()).toBe(expected);
    expect(root.dataset.textSize).toBe(size);
  });

  it("asks for Apple's body font on iOS alone — macOS Safari has it at 13px", () => {
    expect(boot({ ios: true, px: 17 }).fonts[0]).toContain("-apple-system-body");
    expect(boot({ ios: false, px: 16 }).fonts[0]).not.toContain("-apple-system-body");
  });

  it("follows a change made while the app was in the background", () => {
    const phone = boot({ ios: true, px: 28 });
    phone.size(17);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(scale()).toBe("1");
    expect(root.dataset.textSize).toBeUndefined();
  });

  it("leaves nothing behind in the page, and stays at 1 if it can't measure", () => {
    boot({ ios: true, px: NaN });
    expect(scale()).toBe("1");
    expect(root.querySelector(":scope > span")).toBeNull();
  });
});
