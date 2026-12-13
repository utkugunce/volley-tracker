// @vitest-environment node
import { expect, it, vi } from "vitest";
import { getSupabaseFixtures } from "../supabaseFixtures";
import { getSupabaseAdmin } from "../supabaseAdmin";

vi.mock("../supabaseAdmin", () => ({ getSupabaseAdmin: vi.fn() }));

it("orders same-day matches by ID and tolerates overlapping pages", async () => {
  const rows = Array.from({ length: 1001 }, (_, i) => ({
    id: String(i), city_slug: "adana", match_date: "2026-10-28",
  }));
  const orders: string[] = [];
  const from = (table: string) => {
    const query = {
      select: () => query,
      order: (key: string) => {
        if (table === "matches") orders.push(key);
        return query;
      },
      range: (start: number) => ({
        data: table === "matches" ? (start ? rows.slice(999) : rows.slice(0, 1000)) : [],
      }),
    };
    return query;
  };
  vi.mocked(getSupabaseAdmin).mockReturnValue({ from } as unknown as ReturnType<typeof getSupabaseAdmin>);
  const result = await getSupabaseFixtures("all");
  expect(orders).toEqual(["match_date", "id", "match_date", "id"]);
  expect(result?.matches).toHaveLength(1001);
  expect(result?.matches.at(-1)?.id).toBe("1000");
});
