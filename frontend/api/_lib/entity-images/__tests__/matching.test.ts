import { describe, expect, it, vi } from "vitest";
import { entityImageCacheKey } from "../index.js";
import { selectImages } from "../select.js";
import { candidate } from "./helpers.js";

describe("entity context before deterministic or model selection", () => {
  it.each([
    {
      entity: { name: "Vue", type: "JavaScript framework" },
      image: { title: "Vue (lead image of Wikipedia article) — Church in Vue.jpg", description: "Commune in Loire-Atlantique, France", origin: "wikipedia" as const, exactTitle: true },
    },
    {
      entity: { name: "Vue", type: "JavaScript framework" },
      image: { title: "Vue de Lisbonne.jpg", description: "View of the city from the sea" },
    },
    {
      entity: { name: "Barcelona", type: "football club" },
      image: { title: "Barcelona (lead image of Wikipedia article) — Evening light over Barcelona.jpg", description: "City and municipality in Catalonia, Spain", origin: "wikipedia" as const, exactTitle: true },
    },
    {
      entity: { name: "FC Barcelona", type: "football club" },
      image: { title: "Camp Nou - FC Barcelona, SP(4).jpg" },
    },
    {
      entity: { name: "Portugal", type: "country" },
      image: { title: "Mask Diabo of Portugal used on folk fest and rituals.jpg" },
    },
    {
      entity: { name: "Portugal", type: "country" },
      image: { title: "2016 Litoral de Madeira. Portugal b.jpg" },
    },
    {
      entity: { name: "Portugal", type: "country" },
      image: { title: "Portugal national football team", description: "Men's national football team", origin: "wikipedia" as const, exactTitle: true },
    },
    {
      entity: { name: "Portugal", type: "country" },
      image: { title: "Portugal (lead image of Wikipedia article) — Madeira Portugal.jpg", description: "Country in Southwestern Europe", origin: "wikipedia" as const, exactTitle: true },
    },
  ])("rejects $image.title for $entity.name without model spend", async ({ entity, image }) => {
    const generate = vi.fn(async () => '{"picks":[{"id":0,"role":"product"}]}');
    expect(await selectImages(entity, [candidate(image)], 4, { generate })).toEqual({ picks: [], usedModel: false });
    expect(generate).not.toHaveBeenCalled();
  });

  it("keeps a correctly identified Vue.js article and a country map", async () => {
    const generate = vi.fn(async () => '{"picks":[{"id":0,"role":"diagram"}]}');
    const vue = candidate({ title: "Vue.js architecture.png", description: "JavaScript framework architecture" });
    expect((await selectImages({ name: "Vue", type: "JavaScript framework" }, [vue], 4, { generate })).picks).toHaveLength(1);
    const portugal = candidate({ title: "Portugal map.png", role: "diagram" });
    expect((await selectImages({ name: "Portugal", type: "country" }, [portugal], 4, { generate })).picks).toHaveLength(1);
  });

  it("does not share ambiguous-name choices across detected entity types", () => {
    expect(entityImageCacheKey({ name: "Barcelona", type: "city" }, 4)).not.toBe(entityImageCacheKey({ name: "Barcelona", type: "football club" }, 4));
  });

  it.each(["Manchester City", "Oklahoma City Thunder"])("keeps %s team images when City is part of the name", async (name) => {
    const generate = vi.fn(async () => '{"picks":[]}');
    const image = candidate({
      title: `${name} (lead image of Wikipedia article) — ${name} team.jpg`,
      description: "Professional sports club and team",
      origin: "wikipedia",
      exactTitle: true,
    });
    expect((await selectImages({ name, type: "sports team" }, [image], 4, { generate })).picks).toEqual([image]);
    expect(generate).not.toHaveBeenCalled();
  });

  it("still rejects a City club's stadium, skyline and trophy", async () => {
    const generate = vi.fn(async () => '{"picks":[{"id":0,"role":"photo"}]}');
    for (const subject of ["stadium", "skyline", "trophy"]) {
      expect((await selectImages({ name: "Manchester City", type: "football club" }, [candidate({ title: `Manchester City ${subject}.jpg` })], 4, { generate })).picks).toEqual([]);
    }
    expect(generate).not.toHaveBeenCalled();
  });
});
