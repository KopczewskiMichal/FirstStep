import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import SettingsComponent from "./SettingsComponent";
import * as settingsUtils from "./settings";
import { useConfig } from "./useConfig";

jest.mock("./settings", () => ({
  ...jest.requireActual("./settings"),
  updateConfig: jest.fn(),
}));
jest.mock("./useConfig", () => ({ useConfig: jest.fn() }));

const baseConfig = {
  treshold: 0.1,
  recordingDuration: 3000,
  playbackSpeed: 1.0,
  mode: "DLINE",
  pre_snap_time_limits: [2000, 7000],
};

describe("SettingsComponent - Unit Tests", () => {
  const mockOnClose = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useConfig as jest.Mock).mockReturnValue(baseConfig);
  });

  it("pokazuje czytelne wartości", () => {
    render(<SettingsComponent onClose={mockOnClose} />);
    expect(screen.getByText("10%")).toBeInTheDocument();
    expect(screen.getByText("3.0 s")).toBeInTheDocument();
    expect(screen.getByText("1×")).toBeInTheDocument();
    expect(screen.getByText("2.0 s")).toBeInTheDocument();
    expect(screen.getByText("7.0 s")).toBeInTheDocument();
  });

  it("aktualizuje treshold po zmianie suwaka", () => {
    render(<SettingsComponent onClose={mockOnClose} />);
    const sliders = screen.getAllByRole("slider");
    fireEvent.change(sliders[0], { target: { value: "0.25" } });
    expect(settingsUtils.updateConfig).toHaveBeenCalledWith({ treshold: 0.25 });
  });

  it("aktualizuje Recording length", () => {
    render(<SettingsComponent onClose={mockOnClose} />);
    const slider = screen.getByLabelText(/Recording length/i);
    fireEvent.change(slider, { target: { value: "5000" } });
    expect(settingsUtils.updateConfig).toHaveBeenCalledWith({ recordingDuration: 5000 });
  });

  it("pilnuje, żeby earliest snap <= latest snap", () => {
    render(<SettingsComponent onClose={mockOnClose} />);
    fireEvent.change(screen.getByLabelText(/Earliest snap/i), { target: { value: "9000" } });
    expect(settingsUtils.updateConfig).toHaveBeenCalledWith({ pre_snap_time_limits: [9000, 9000] });
  });

  it("ukrywa ustawienia snapu w trybie SPRINT", () => {
    (useConfig as jest.Mock).mockReturnValue({ ...baseConfig, mode: "SPRINT" });
    render(<SettingsComponent onClose={mockOnClose} />);
    expect(screen.queryByText(/Earliest snap/i)).not.toBeInTheDocument();
  });

  it("zamyka się przyciskiem, kliknięciem obok i klawiszem Esc", () => {
    render(<SettingsComponent onClose={mockOnClose} />);
    fireEvent.click(screen.getByLabelText("Close"));
    fireEvent.click(screen.getByTestId("settings-backdrop"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(mockOnClose).toHaveBeenCalledTimes(3);
  });
});
