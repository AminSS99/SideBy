// Russian strings only. Each `?ru` import is its own module to the bundler, so
// the other languages in the same file are left out of this chunk.
// Generated order follows extra/index.ts; locales.test.ts checks nothing is missing.
import { ru as billing } from "./billing?ru";
import { ru as settings } from "./settings?ru";
import { ru as share } from "./share?ru";
import { ru as decisionIntel } from "./decisionIntel?ru";
import { ru as decisionMatrix } from "./decisionMatrix?ru";
import { ru as decisionWatch } from "./decisionWatch?ru";
import { ru as workspaces } from "./workspaces?ru";
import { ru as insight } from "./insight?ru";
import { ru as marketing } from "./marketing?ru";
import { ru as serverAndMobile } from "./serverAndMobile?ru";
import { ru as studio } from "./studio?ru";
import { ru as benchmarks } from "./benchmarks?ru";
import { ru as push } from "./push?ru";
import { ru as everyday } from "./everyday?ru";
import { ru as discoveries } from "./discoveries?ru";
import { ru as handoff } from "./handoff?ru";
import { ru as experience } from "./experience?ru";

export const ruExtra: Record<string, string> = { ...billing, ...settings, ...share, ...decisionIntel, ...decisionMatrix, ...decisionWatch, ...workspaces, ...insight, ...marketing, ...serverAndMobile, ...studio, ...benchmarks, ...push, ...everyday, ...discoveries, ...handoff, ...experience };
