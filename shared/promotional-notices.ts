export const PROMOTIONAL_NOTICES_DISMISSED = "commercial-prompts-dismissed";

export const PROMOTIONAL_NOTICE_HINTS = [
  PROMOTIONAL_NOTICES_DISMISSED,
  "onboarding-cloud-v1", "cloud-trial-intro-v1",
  "pro-introduction-dismissed-v2", "pro-introduction-dismissed-v3",
  "teams-2026-11b", "whats-new-2026-11b", "whats-new-2026-11",
  "modelgo-offer-2026-11", "boat-credit-2026-11",
] as const;

type NoticeRecord = { hintsSeen?: readonly string[] } | null | undefined;

export function promotionalNoticesDismissed(record: NoticeRecord): boolean {
  return record?.hintsSeen?.includes(PROMOTIONAL_NOTICES_DISMISSED) === true;
}

export function promotionalNoticeSuppressed(record: NoticeRecord, id: string): boolean {
  return promotionalNoticesDismissed(record) && /^(?:cloud-trial-intro-|pro-introduction-|teams-|whats-new-|modelgo-offer-|boat-credit-)/.test(id);
}

export function dismissPromotionalNotices<T extends { onboarding?: { hintsSeen?: string[] } }>(config: T): T & { onboarding: { hintsSeen: string[] } } {
  return {
    ...config,
    onboarding: {
      ...config.onboarding,
      hintsSeen: [...new Set([...(config.onboarding?.hintsSeen ?? []), ...PROMOTIONAL_NOTICE_HINTS])],
    },
  };
}
