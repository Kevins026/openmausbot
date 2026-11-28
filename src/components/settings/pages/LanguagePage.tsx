import { t } from "@/lib/i18n";
import { useActiveLocale } from "@/lib/use-active-locale";
import { LanguageRow } from "../../AppSettingsRows";
import { SettingsGroup, SettingsRows } from "../../SettingsPrimitives";

export function LanguagePage() {
  useActiveLocale();
  return <SettingsGroup block="language" footnote={t("settings.language.scopeHint")}>
    <SettingsRows><LanguageRow /></SettingsRows>
  </SettingsGroup>;
}
