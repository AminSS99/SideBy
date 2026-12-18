// Azerbaijani strings only. Each `?az` import is its own module to the bundler, so
// the other languages in the same file are left out of this chunk.
// Generated order follows extra/index.ts; locales.test.ts checks nothing is missing.
import { az as billing } from "./billing?az";
import { az as settings } from "./settings?az";
import { az as share } from "./share?az";
import { az as decisionIntel } from "./decisionIntel?az";
import { az as decisionMatrix } from "./decisionMatrix?az";
import { az as decisionWatch } from "./decisionWatch?az";
import { az as workspaces } from "./workspaces?az";
import { az as insight } from "./insight?az";
import { az as marketing } from "./marketing?az";
import { az as serverAndMobile } from "./serverAndMobile?az";
import { az as studio } from "./studio?az";
import { az as benchmarks } from "./benchmarks?az";
import { az as push } from "./push?az";
import { az as everyday } from "./everyday?az";
import { az as discoveries } from "./discoveries?az";
import { az as handoff } from "./handoff?az";
import { az as experience } from "./experience?az";

export const azExtra: Record<string, string> = { ...billing, ...settings, ...share, ...decisionIntel, ...decisionMatrix, ...decisionWatch, ...workspaces, ...insight, ...marketing, ...serverAndMobile, ...studio, ...benchmarks, ...push, ...everyday, ...discoveries, ...handoff, ...experience };
