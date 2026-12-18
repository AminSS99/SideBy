/** Tests render synchronously, so load every language before each file runs. */
import { loadLanguage } from "./src/i18n";

await Promise.all([loadLanguage("az"), loadLanguage("ru")]);
