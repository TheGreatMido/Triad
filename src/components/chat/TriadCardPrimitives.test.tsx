import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TriadCard, TriadStateIndicator } from "./TriadCardPrimitives";

describe("TriadCard", () => {
  it("lifts the card surface on hover in dark mode", () => {
    render(<TriadCard data-testid="card">Content</TriadCard>);

    const card = screen.getByTestId("card");
    expect(card.className).toContain("dark:bg-(--background-lighter)");
    expect(card.className).toContain("dark:hover:bg-muted/50");
  });
});

describe("TriadStateIndicator", () => {
  it("renders warning state with an amber indicator", () => {
    const { container } = render(
      <TriadStateIndicator state="warning" warningLabel="Needs attention" />,
    );

    expect(screen.getByText("Needs attention")).toBeTruthy();
    expect(container.querySelector(".text-amber-600")).toBeTruthy();
  });
});
