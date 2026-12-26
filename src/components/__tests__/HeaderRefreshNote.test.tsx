import { render, screen, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { Header } from "../Header";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/fikstur",
  useSearchParams: () => new URLSearchParams(),
}));

describe("Header yenileme uyarısı", () => {
  afterEach(cleanup);
  const props = { activeTab: "fixtures", onSelectTab: vi.fn(), updatedAt: "2026-12-20T10:00:00+03:00" } as const;

  it("uyarı varsa durum olarak gösterir", () => {
    render(<Header {...(props as unknown as React.ComponentProps<typeof Header>)} refreshNote="Eksik güncelleme" />);
    expect(screen.getByRole("status").textContent).toBe("Eksik güncelleme");
  });

  it("uyarı yoksa bir şey eklemez", () => {
    render(<Header {...(props as unknown as React.ComponentProps<typeof Header>)} />);
    expect(screen.queryByText(/güncelleme/i)).toBeNull();
  });
});
