import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import SessionStatsComponent, { summarize } from "./SessionStatsComponent";
import { RepResult } from "./DrillController";

const reps: RepResult[] = [
  { kind: "ok", ms: 320 },
  { kind: "falseStart" },
  { kind: "ok", ms: 280 },
  { kind: "noMovement" },
];

describe("summarize", () => {
  it("liczy best/avg tylko z udanych powtórzeń", () => {
    expect(summarize(reps)).toEqual({ count: 4, valid: 2, best: 280, avg: 300, falseStarts: 1 });
  });

  it("pusta sesja", () => {
    expect(summarize([])).toEqual({ count: 0, valid: 0, best: null, avg: null, falseStarts: 0 });
  });
});

describe("SessionStatsComponent", () => {
  it("nic nie renderuje bez powtórzeń", () => {
    const { container } = render(<SessionStatsComponent reps={[]} onClear={jest.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("pokazuje statystyki i czyści sesję", () => {
    const onClear = jest.fn();
    render(<SessionStatsComponent reps={reps} onClear={onClear} />);
    expect(screen.getByText("280", { selector: "b" })).toBeInTheDocument();
    expect(screen.getByText("300")).toBeInTheDocument();
    expect(screen.getByText("FS")).toBeInTheDocument();
    jest.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByLabelText("Clear session"));
    expect(onClear).toHaveBeenCalled();
  });
});
