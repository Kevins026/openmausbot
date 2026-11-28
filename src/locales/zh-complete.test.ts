import { expect, it } from "vitest";
import en from "./en.json";
import zh from "./zh.json";

const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();

it("keeps Simplified Chinese complete with all message placeholders intact", () => {
  const translated: Record<string, string> = zh;
  expect(Object.keys(en).filter(key => !translated[key]?.trim())).toEqual([]);
  expect(Object.entries(en).filter(([key, value]) =>
    JSON.stringify(placeholders(value)) !== JSON.stringify(placeholders(translated[key] ?? "")),
  ).map(([key]) => key)).toEqual([]);
});
