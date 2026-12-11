import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import StanceCheckComponent from "./StanceCheckComponent";
import { StanceResult } from "./stanceCheck";

const result = (okIds: string[]): StanceResult => {
  const checks = [
    { id: "hand", label: "Hand down", value: "5%" },
    { id: "back", label: "Flat back", value: "40°" },
  ].map((c) => ({ ...c, ok: okIds.includes(c.id), tip: okIds.includes(c.id) ? null : `Fix ${c.id}` }));
  const passed = checks.filter((c) => c.ok).length;
  return { visible: true, mode: "DLINE", checks, passed, total: checks.length, good: passed === checks.length };
};

describe("StanceCheckComponent", () => {
  it("czeka na zawodnika bez wyniku", () => {
    render(<StanceCheckComponent result={null} live mode="DLINE" />);
    expect(screen.getByText(/waiting for athlete/i)).toBeInTheDocument();
  });

  it("pokazuje komunikat, gdy ciało nie jest widoczne", () => {
    render(<StanceCheckComponent result={{ visible: false, message: "Get your full body in frame" }} live mode="SPRINT" />);
    expect(screen.getByText("Get your full body in frame")).toBeInTheDocument();
  });

  it("pokazuje pierwszą poprawkę i wynik", () => {
    render(<StanceCheckComponent result={result(["hand"])} live mode="DLINE" />);
    expect(screen.getByText("Fix back")).toBeInTheDocument();
    expect(screen.getByText("1/2")).toBeInTheDocument();
  });

  it("chwali dobry stance i oznacza zamrożony wynik", () => {
    render(<StanceCheckComponent result={result(["hand", "back"])} live={false} mode="DLINE" />);
    expect(screen.getByText(/STANCE LOOKS GOOD/)).toBeInTheDocument();
    expect(screen.getByText(/AT SET/)).toBeInTheDocument();
  });
});
