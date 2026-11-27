import { describe, expect, it } from "vitest";
import { dismissPromotionalNotices, promotionalNoticeSuppressed, promotionalNoticesDismissed } from "./promotional-notices.ts";

describe("dismissed commercial reminders", () => {
  it("preserves all providers, profile and onboarding state when dismissing promotions", () => {
    const before = { instances: { codex: { driver: "codex" }, workbuddy: { driver: "customAcp" }, doubao: { driver: "customAcp" } },
      profile: { name: "Me" }, onboarding: { completedAt: "2026-11-27", hintsSeen: ["existing-hint"] } };
    const after = dismissPromotionalNotices(before);
    expect(after.instances).toEqual(before.instances);
    expect(after.profile).toEqual(before.profile);
    expect(after.onboarding.completedAt).toBe(before.onboarding.completedAt);
    expect(after.onboarding.hintsSeen).toContain("existing-hint");
    expect(promotionalNoticesDismissed(after.onboarding)).toBe(true);
    expect(dismissPromotionalNotices(after)).toEqual(after);
    expect(before.onboarding.hintsSeen).toEqual(["existing-hint"]);
  });
  it("suppresses current and future commercial campaigns, keeping operational notices", () => {
    const record = dismissPromotionalNotices({}).onboarding;
    for (const id of ["cloud-trial-intro-v1", "modelgo-offer-2027-01", "teams-2027-01", "whats-new-2027-01", "boat-credit-2027-01"])
      expect(promotionalNoticeSuppressed(record, id), id).toBe(true);
    for (const id of ["phone-app-update", "cloud-trial-notice", "cloud-notice", "simple-mode-prompt"])
      expect(promotionalNoticeSuppressed(record, id), id).toBe(false);
    expect(promotionalNoticeSuppressed(undefined, "cloud-trial-intro-v1")).toBe(false);
  });
});
