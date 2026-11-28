// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { activeLocale, loadLocale, t } from "@/lib/i18n";
import { effectiveLanguage, languageChoice, useLanguageChoice, usePageLanguage } from "@/lib/language-preference";
import { LanguagePage } from "./LanguagePage";

vi.mock("@/state/store-select", () => ({
  sameFields: () => true,
  useStoreSelector: (select: (state: unknown) => unknown) => select({ config: {} }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
let host: HTMLDivElement | undefined;

function Page() {
  usePageLanguage(effectiveLanguage(useLanguageChoice(), undefined));
  return createElement(LanguagePage);
}

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
});

it("switches the visible language immediately and retains it after remounting", async () => {
  localStorage.setItem("omb-language", "en");
  await loadLocale("en");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(createElement(Page)));
  const select = host.querySelector("select")!;
  expect(select.value).toBe("en");
  await act(async () => {
    select.value = "zh";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(activeLocale()).toBe("zh"));
  });
  expect(host.textContent).toContain("语言");
  expect(host.textContent).toContain(t("settings.language.scopeHint"));
  expect(localStorage.getItem("omb-language")).toBe("zh");
  expect(languageChoice()).toBe("zh");
  expect(document.documentElement.lang).toBe("zh");
  await act(async () => root!.unmount());
  root = createRoot(host);
  await act(async () => root!.render(createElement(Page)));
  expect(host.querySelector("select")!.value).toBe("zh");
  await act(async () => {
    const select = host!.querySelector("select")!;
    select.value = "en";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(activeLocale()).toBe("en"));
  });
  expect(host.textContent).toContain("Language");
});
