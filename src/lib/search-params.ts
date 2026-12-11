import { z } from "zod";

/** The search params of a page, as Next.js gives them. */
export type SearchParams = Promise<
  Record<string, string | string[] | undefined>
>;

/** `?shade=`: only the exact value `time` gives `time`; a repeated parameter uses its first value. */
const Shade = z.preprocess(
  (value) => (Array.isArray(value) ? value[0] : value),
  z.enum(["cost", "time"]).catch("cost"),
);

/** What a page shades by: cost per phase, or craft time per phase. */
export type ShadeBy = z.infer<typeof Shade>;

/** Read `?shade=` of a page. */
export async function readShade(searchParams: SearchParams): Promise<ShadeBy> {
  return Shade.parse((await searchParams).shade);
}

/** `?skill=`: its value; undefined for none or a repeated parameter. */
const Skill = z.string().optional().catch(undefined);

/** Read `?skill=` of a page. */
export async function readSkill(
  searchParams: SearchParams,
): Promise<string | undefined> {
  return Skill.parse((await searchParams).skill);
}
