// @vitest-environment node
import { EventEmitter } from "events";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { execFile, spawn } from "child_process";
import { getLocalFullScrapeJob, runLocalScraper, startLocalFullScrapeJob } from "../scrapeTrigger";
import { GET as fixturesGet } from "@/app/api/fixtures/route";
import { GET as statusGet } from "@/app/api/sync/status/route";

vi.mock("child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("child_process")>();
  return { ...actual, execFile: vi.fn(), spawn: vi.fn() };
});

const SCRIPT = "scripts/scrape_all_provinces.py";

function exitExecFileWith(code: number) {
  vi.mocked(execFile).mockImplementation(((...args: unknown[]) => {
    const done = args[args.length - 1] as (err: unknown, out?: unknown) => void;
    if (code === 0) done(null, { stdout: "", stderr: "" });
    else done(Object.assign(new Error(`exit ${code}`), { code }));
  }) as unknown as typeof execFile);
}

function exitSpawnWith(code: number) {
  vi.mocked(spawn).mockImplementation((() => {
    const child = new EventEmitter();
    setTimeout(() => child.emit("close", code), 0);
    return child;
  }) as unknown as typeof spawn);
}

describe("scraper çıkış kodları", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ADMIN_TOKEN", "admin-secret");
    vi.stubEnv("SYNC_PASSWORD", "admin-secret");
    (globalThis as { __volleyActiveLocalScrape?: unknown }).__volleyActiveLocalScrape = null;
  });

  afterEach(() => vi.unstubAllEnvs());

  it.each([
    [0, "success"],
    [3, "partial"],
    [4, "skipped"],
  ])("çıkış kodu %i -> %s", async (code, outcome) => {
    exitExecFileWith(code);
    await expect(runLocalScraper(SCRIPT, 1000)).resolves.toBe(outcome);
  });

  it("çıkış kodu 1 hata fırlatır", async () => {
    exitExecFileWith(1);
    await expect(runLocalScraper(SCRIPT, 1000)).rejects.toThrow();
  });

  it.each([
    [0, "success", "completed"],
    [3, "partial", "completed"],
    [4, "skipped", "pending"],
    [1, "failure", "failed"],
  ])("arka plan işi: çıkış kodu %i -> %s", async (code, conclusion, stage) => {
    exitSpawnWith(code);
    startLocalFullScrapeJob();
    await vi.waitFor(() => expect(getLocalFullScrapeJob()?.status).toBe("completed"));
    expect(getLocalFullScrapeJob()?.conclusion).toBe(conclusion);

    const res = await statusGet(
      new Request("http://localhost:3000/api/sync/status", {
        headers: { authorization: "Bearer admin-secret" },
      })
    );
    const body = await res.json();
    expect(body.stages.map((s: { status: string }) => s.status)).toContain(stage);
  });

  it.each([
    [3, "198.51.100.31", { attempted: true, success: false }, /eksik/i],
    [4, "198.51.100.32", { attempted: false, success: true }, /atlandı/i],
  ])("/api/fixtures yenilemesi çıkış kodu %i durumunu bildirir", async (code, ip, flags, text) => {
    exitExecFileWith(code);
    const res = await fixturesGet(
      new Request("http://localhost:3000/api/fixtures?city=istanbul&refresh=1", {
        headers: { authorization: "Bearer admin-secret", "x-forwarded-for": ip },
      })
    );
    const body = await res.json();
    expect(body.sync).toMatchObject(flags);
    expect(body.sync.message).toMatch(text);
  });
});

describe("yayın zinciri", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NODE_ENV", "development");
    (globalThis as { __volleyActiveLocalScrape?: unknown }).__volleyActiveLocalScrape = null;
  });
  afterEach(() => vi.unstubAllEnvs());

  it("yerel yenileme betiği argümansız çağırır; Supabase'e yazma istemez", async () => {
    exitExecFileWith(0);
    await runLocalScraper(SCRIPT, 1000);
    exitSpawnWith(0);
    startLocalFullScrapeJob();
    await vi.waitFor(() => expect(getLocalFullScrapeJob()?.status).toBe("completed"));

    for (const call of [vi.mocked(execFile).mock.calls[0], vi.mocked(spawn).mock.calls[0]]) {
      const args = call[1] as string[];
      expect(args).toHaveLength(1);
      expect(args[0]).toMatch(/scrape_all_provinces\.py$/);
    }
  });
});

describe("GitHub Actions sonucu", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ["success", "Report skipped scrape", "success", "skipped"],
    ["failure", "Report partial scrape", "failure", "partial"],
    ["failure", "Publish validated data to main", "failure", "failure"],
  ])("run %s + %s adımı -> %s", async (runConclusion, step, stepConclusion, expected) => {
    vi.stubEnv("SYNC_PASSWORD", "admin-secret");
    vi.stubEnv("GITHUB_TOKEN", "gh-test");
    vi.stubEnv("GITHUB_REPOSITORY", "owner/repo");
    (globalThis as { __volleyActiveLocalScrape?: unknown }).__volleyActiveLocalScrape = null;
    const now = new Date().toISOString();
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      new Response(JSON.stringify(
        url.includes("/jobs")
          ? { jobs: [{ steps: [{ name: step, status: "completed", conclusion: stepConclusion }] }] }
          : { workflow_runs: [{ id: 1, status: "completed", conclusion: runConclusion, created_at: now, updated_at: now, jobs_url: "https://api.github.com/jobs" }] }
      ), { status: 200 })
    ));

    const res = await statusGet(new Request("http://localhost:3000/api/sync/status", {
      headers: { authorization: "Bearer admin-secret" },
    }));
    expect((await res.json()).conclusion).toBe(expected);
  });
});
