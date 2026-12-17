import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import DisplayVideoComponent from "./DisplayVideoComponent";

const refs = () => ({
  videoRef: { current: null },
  canvasRef: { current: null },
  playbackVideoRef: { current: null },
});

describe("DisplayVideoComponent callout", () => {
  it("wypełnia ekran kolorem bloku i pokazuje napis", () => {
    render(
      <DisplayVideoComponent {...refs()} playbackVideoUrl={null} playbackSpeed={1} isActive callout={{ text: "REACH", bg: "#dc2626", color: "#ffffff" }} />
    );
    const el = screen.getByTestId("callout");
    expect(el).toHaveStyle({ backgroundColor: "#dc2626" });
    expect(screen.getByText("REACH")).toBeInTheDocument();
  });

  it("bez calloutu nie ma nakładki", () => {
    render(<DisplayVideoComponent {...refs()} playbackVideoUrl={null} playbackSpeed={1} isActive />);
    expect(screen.queryByTestId("callout")).not.toBeInTheDocument();
  });
});
