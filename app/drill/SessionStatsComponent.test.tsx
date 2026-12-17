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
    expect(summarize(reps)).toEqual({ count: 4, valid: 2, best: 280, avg: 300, falseStarts: 1, reads: null, hands: null, avgGetOff: null });
  });

  it("pusta sesja", () => {
    expect(summarize([])).toEqual({ count: 0, valid: 0, best: null, avg: null, falseStarts: 0, reads: null, hands: null, avgGetOff: null });
  });
});

it("średni get-off", () => {
  expect(summarize([{ kind: "ok", ms: 300, getOffMs: 200 }, { kind: "ok", ms: 300, getOffMs: 100 }, { kind: "ok", ms: 300 }]).avgGetOff).toBe(150);
});

it("ręce: HANDS HIGH dopiero przy >= 2 z ostatnich 5", () => {
  const h = (heightVerdict: "ok" | "high", style: "airplane" | "helicopter" = "airplane") =>
    ({ kind: "ok", ms: 300, hands: { struck: true, strikeMs: 200, height: 0, heightVerdict, windUp: false, loop: false, style } }) as RepResult;
  expect(summarize([h("high"), h("ok"), h("ok")]).hands).toMatchObject({ recentHigh: 1, airplane: 3 });
  const two = summarize([h("high"), h("ok"), h("high", "helicopter")]);
  expect(two.hands).toMatchObject({ recentHigh: 2, airplane: 2, total: 3 });
  render(<SessionStatsComponent reps={[h("high"), h("high")]} onClear={jest.fn()} />);
  expect(screen.getByText(/HANDS HIGH 2\/2/)).toBeInTheDocument();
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
