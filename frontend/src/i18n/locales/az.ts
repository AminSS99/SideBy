import type { MessageKey } from "./en";
import { azBase } from "./az.base";
import { azExtra } from "./extra/az";

export const az: Partial<Record<MessageKey, string>> = { ...azBase, ...azExtra };
