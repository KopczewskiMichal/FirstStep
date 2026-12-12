import { render, act, screen } from "@testing-library/react";
import { DRILL_STRATEGIES, DrillController, getOffAngle, hipMid, torsoLengthX } from "./DrillController";
import * as settings from "./settings";
import * as footballUtils from "./footballDrillUtils";
import * as sprintUtils from "./sprintDrillUtils";

// 1. Mockujemy moduły narzędziowe
jest.mock("./settings");
jest.mock("./footballDrillUtils");
jest.mock("./sprintDrillUtils");

jest.mock("./footballDrillUtils", () => ({
  // Pozwalamy rutynie być mockiem (do sprawdzania .toHaveBeenCalled)
  footballRoutine: jest.fn(),
  // Funkcja procesująca musi zwracać obiekt, żeby destructuring nie wywalił błędu
  process_football_landmarks: jest.fn((landmarks) => ({
    hipX: landmarks[0][0].x,
    groundWristY: landmarks[0][1].y,
    ankleY: landmarks[0][2].y
  }))
}));

jest.mock("./sprintDrillUtils", () => ({
  sprintRoutine: jest.fn(),
  process_sprint_landmarks: jest.fn((landmarks) => ({
    hipX: landmarks[0][0].x,
    groundWristY: landmarks[0][1].y,
    ankleY: landmarks[0][2].y
  }))
}));

// 2. Mockujemy requestAnimationFrame (JSDOM go nie posiada)
global.requestAnimationFrame = (callback: FrameRequestCallback) => 
  setTimeout(() => callback(Date.now()), 16) as any;
global.cancelAnimationFrame = (id: any) => clearTimeout(id);

describe("DrillController Integration Tests", () => {
  const mockStartRecording = jest.fn();
  
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    (settings.getTreshold as jest.Mock).mockReturnValue(0.05);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("powinien odpalić sprintRoutine, gdy mode to SPRINT i gracz wejdzie w pozycję", async () => {
    // GIVEN: Tryb SPRINT
    (settings.getMode as jest.Mock).mockReturnValue("SPRINT");
    
    // Dane symulujące gracza w niskiej pozycji (wrist blisko ankle)
    const mockLandmarksRef = { 
      current: [[
        { x: 0.5, y: 0.8, z: 0.1 }, // hip (idx 0 w uproszczeniu Twoich utilsów)
        { x: 0.5, y: 0.9, z: 0.1 }, // wrist
        { x: 0.5, y: 0.95, z: 0.1 } // ankle
      ]] as any
    };

    // WHEN: Renderujemy komponent
    render(
      <DrillController 
        landmarksRef={mockLandmarksRef} 
        startRecordingCommandRef={{ current: mockStartRecording }} 
      />
    );

    // KROK KLUCZOWY: Popychamy czas, aby pętla loop (RAF) wykonała przynajmniej jeden obieg
    await act(async () => {
      jest.advanceTimersByTime(32); // Dwie klatki dla pewności
    });

    // THEN: Powinna zostać zawołana rutyna sprinterska
    expect(sprintUtils.sprintRoutine).toHaveBeenCalled();
    expect(footballUtils.footballRoutine).not.toHaveBeenCalled();
  });

  it("powinien odpalić footballRoutine, gdy mode to DLINE i gracz wejdzie w pozycję", async () => {
    // GIVEN: Tryb DLINE
    (settings.getMode as jest.Mock).mockReturnValue("DLINE");
    
    const mockLandmarksRef = { 
      current: [[
        { x: 0.5, y: 0.8, z: 0.1 }, 
        { x: 0.5, y: 0.9, z: 0.1 }, 
        { x: 0.5, y: 0.95, z: 0.1 }
      ]] as any
    };

    // WHEN: Renderujemy komponent
    render(
      <DrillController 
        landmarksRef={mockLandmarksRef} 
        startRecordingCommandRef={{ current: mockStartRecording }} 
      />
    );

    // KROK KLUCZOWY: Popychamy czas
    await act(async () => {
      jest.advanceTimersByTime(32);
    });

    // THEN: Powinna zostać zawołana rutyna futbolowa
    expect(footballUtils.footballRoutine).toHaveBeenCalled();
    expect(sprintUtils.sprintRoutine).not.toHaveBeenCalled();
  });

it("powinien przełączyć się na sprint, gdy getMode zacznie zwracać SPRINT", async () => {
  // 1. GIVEN: Zaczynamy jako DLINE
  (settings.getMode as jest.Mock).mockReturnValue("DLINE");
  
  const mockLandmarksRef = { 
    current: [[
      { x: 0.5, y: 0.8, z: 0.1 }, 
      { x: 0.5, y: 0.9, z: 0.1 }, 
      { x: 0.5, y: 0.95, z: 0.1 }
    ]] as any
  };

  render(
    <DrillController 
      landmarksRef={mockLandmarksRef} 
      startRecordingCommandRef={{ current: mockStartRecording }} 
    />
  );

  // Popychamy czas, żeby pętla ruszyła jako Football
  await act(async () => {
    jest.advanceTimersByTime(32);
  });
  expect(footballUtils.process_football_landmarks).toHaveBeenCalled();
  
  // RESETUJEMY MOCKI (ale nie implementację!)
  jest.clearAllMocks();

  // 2. WHEN: Zmieniamy zwracaną wartość przez funkcję
  (settings.getMode as jest.Mock).mockReturnValue("SPRINT");

  // 3. THEN: Popychamy czas o kolejną klatkę (lub dwie dla pewności)
  await act(async () => {
    jest.advanceTimersByTime(64); // Dajemy mu 2 klatki na "załapanie"
  });

  // Teraz musi zawołać sprint, bo w pętli loop jest switch(getMode())
  expect(sprintUtils.process_sprint_landmarks).toHaveBeenCalled();
  expect(footballUtils.process_football_landmarks).not.toHaveBeenCalled();
});

  // Test pomocniczy: sprawdzenie czy nie odpala startu, gdy gracz stoi (wrist daleko od ankle)
  it("nie powinien odpalać żadnej rutyny, gdy gracz stoi", async () => {
    (settings.getMode as jest.Mock).mockReturnValue("SPRINT");
    
    const mockLandmarksRef = { 
      current: [[
        { x: 0.5, y: 0.5, z: 0.1 }, // hip
        { x: 0.5, y: 0.5, z: 0.1 }, // wrist (wysoko)
        { x: 0.5, y: 0.9, z: 0.1 }  // ankle (nisko) -> diff > 0.1
      ]] as any
    };

    render(
      <DrillController 
        landmarksRef={mockLandmarksRef} 
        startRecordingCommandRef={{ current: mockStartRecording }} 
      />
    );

    await act(async () => {
      jest.advanceTimersByTime(32);
    });

    expect(sprintUtils.sprintRoutine).not.toHaveBeenCalled();
    expect(footballUtils.footballRoutine).not.toHaveBeenCalled();
  });

it("powinien obliczyć reactionTime po wykryciu ruchu w fazie GO", async () => {
  let triggerGo: () => void = () => {};
  const sprintSpy = jest.spyOn(DRILL_STRATEGIES, 'SPRINT').mockImplementation((callback) => {
    triggerGo = callback;
  });

  (settings.getMode as jest.Mock).mockReturnValue("SPRINT");
  const mockLandmarksRef = { 
    current: [[
        { x: 0.5, y: 0.8, z: 0.1 }, // hip
        { x: 0.5, y: 0.9, z: 0.1 }, // wrist
        { x: 0.5, y: 0.95, z: 0.1 } // ankle
    ]] as any 
  };

  render(<DrillController landmarksRef={mockLandmarksRef} startRecordingCommandRef={{ current: jest.fn() }} />);

  // 1. Wykrycie pozycji -> komponent odpala startDrill() i przechodzi w stan "SET"
  await act(async () => {
    jest.advanceTimersByTime(32);
  });

  // Musimy poczekać 1 klatkę BĘDĄC w stanie SET, aby loop wykonał: baselineX.current = hipX
  await act(async () => {
    jest.advanceTimersByTime(32); 
  });

  // 2. Teraz możemy bezpiecznie odpalić sygnał GO
  await act(async () => {
    if (triggerGo) triggerGo();
  });

  // 3. Czekamy 250ms "w blokach"
  await act(async () => {
    jest.advanceTimersByTime(250);
  });

  // 4. Biegacz wystrzeliwuje do przodu (zmieniamy referencję)
  mockLandmarksRef.current = [[
    { x: 0.6, y: 0.8, z: 0.1 }, 
    { x: 0.5, y: 0.9, z: 0.1 }, 
    { x: 0.5, y: 0.95, z: 0.1 }
  ]] as any;

  // 5. Pętla rejestruje ruch w fazie GO
  await act(async () => {
    jest.advanceTimersByTime(32);
  });

  // 6. Sprawdzamy czy pokazał się wynik w milisekundach
  const result = screen.getByText(/^\d+ms$/);
  expect(result).toBeTruthy();

  sprintSpy.mockRestore();
});

  it("pokazuje 'No first step detected', gdy po sygnale nie ma ruchu", async () => {
    let triggerGo: () => void = () => {};
    const sprintSpy = jest.spyOn(DRILL_STRATEGIES, "SPRINT").mockImplementation((callback) => {
      triggerGo = callback;
    });
    (settings.getMode as jest.Mock).mockReturnValue("SPRINT");
    const mockLandmarksRef = {
      current: [[
        { x: 0.5, y: 0.8, z: 0.1 },
        { x: 0.5, y: 0.9, z: 0.1 },
        { x: 0.5, y: 0.95, z: 0.1 }
      ]] as any
    };

    render(<DrillController landmarksRef={mockLandmarksRef} startRecordingCommandRef={{ current: jest.fn() }} />);
    await act(async () => { jest.advanceTimersByTime(64); });
    await act(async () => { triggerGo(); });
    await act(async () => { jest.advanceTimersByTime(3500); });

    expect(screen.getByText(/No first step detected/i)).toBeTruthy();
    sprintSpy.mockRestore();
  });

  it("nie startuje kolejnego powtórzenia, dopóki zawodnik nie wstanie", async () => {
    (settings.getMode as jest.Mock).mockReturnValue("DLINE");
    let triggerGo: () => void = () => {};
    const dlineSpy = jest.spyOn(DRILL_STRATEGIES, "DLINE").mockImplementation((callback) => {
      triggerGo = callback;
    });
    const mockLandmarksRef = {
      current: [[
        { x: 0.5, y: 0.8, z: 0.1 },
        { x: 0.5, y: 0.9, z: 0.1 },
        { x: 0.5, y: 0.95, z: 0.1 }
      ]] as any
    };

    render(<DrillController landmarksRef={mockLandmarksRef} startRecordingCommandRef={{ current: jest.fn() }} />);
    await act(async () => { jest.advanceTimersByTime(64); });
    await act(async () => { triggerGo(); });
    mockLandmarksRef.current = [[
      { x: 0.6, y: 0.8, z: 0.1 },
      { x: 0.5, y: 0.9, z: 0.1 },
      { x: 0.5, y: 0.95, z: 0.1 }
    ]] as any;
    await act(async () => { jest.advanceTimersByTime(200); });
    expect(dlineSpy).toHaveBeenCalledTimes(1);

    // wstaje (nadgarstek wysoko) i znowu schodzi do stance
    mockLandmarksRef.current = [[
      { x: 0.6, y: 0.5, z: 0.1 },
      { x: 0.6, y: 0.4, z: 0.1 },
      { x: 0.6, y: 0.95, z: 0.1 }
    ]] as any;
    await act(async () => { jest.advanceTimersByTime(64); });
    mockLandmarksRef.current = [[
      { x: 0.6, y: 0.8, z: 0.1 },
      { x: 0.6, y: 0.9, z: 0.1 },
      { x: 0.6, y: 0.95, z: 0.1 }
    ]] as any;
    await act(async () => { jest.advanceTimersByTime(64); });
    expect(dlineSpy).toHaveBeenCalledTimes(2);
    dlineSpy.mockRestore();
  });

  it("wykrywa falstart: ruch bioder w fazie SET anuluje rutynę", async () => {
    const cancel = jest.fn();
    const sprintSpy = jest.spyOn(DRILL_STRATEGIES, "SPRINT").mockImplementation(() => cancel);
    (settings.getMode as jest.Mock).mockReturnValue("SPRINT");
    const mockLandmarksRef = {
      current: [[
        { x: 0.5, y: 0.8, z: 0.1 },
        { x: 0.5, y: 0.9, z: 0.1 },
        { x: 0.5, y: 0.95, z: 0.1 }
      ]] as any
    };

    render(<DrillController landmarksRef={mockLandmarksRef} startRecordingCommandRef={{ current: jest.fn() }} />);
    await act(async () => { jest.advanceTimersByTime(600); }); // wszedł w SET i się ustabilizował
    mockLandmarksRef.current = [[
      { x: 0.6, y: 0.8, z: 0.1 },
      { x: 0.5, y: 0.9, z: 0.1 },
      { x: 0.5, y: 0.95, z: 0.1 }
    ]] as any;
    await act(async () => { jest.advanceTimersByTime(64); });

    expect(cancel).toHaveBeenCalled();
    expect(screen.getByText("FALSE START")).toBeTruthy();
    sprintSpy.mockRestore();
  });
});

describe("torsoLengthX", () => {
  it("liczy długość tułowia w jednostkach x", () => {
    const lm: any[] = [];
    lm[11] = { x: 0.5, y: 0.3 }; lm[12] = { x: 0.5, y: 0.3 };
    lm[23] = { x: 0.5, y: 0.6 }; lm[24] = { x: 0.5, y: 0.6 };
    expect(torsoLengthX(lm, 4 / 3)).toBeCloseTo(0.3 / (4 / 3));
    expect(torsoLengthX([] as any, 4 / 3)).toBeNull();
  });
});

describe("sprint: reakcja < 100 ms", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (settings.getTreshold as jest.Mock).mockReturnValue(0.05);
  });
  afterEach(() => jest.useRealTimers());

  it("to falstart wg przepisów", async () => {
    let triggerGo: () => void = () => {};
    const spy = jest.spyOn(DRILL_STRATEGIES, "SPRINT").mockImplementation((cb) => {
      triggerGo = cb;
    });
    (settings.getMode as jest.Mock).mockReturnValue("SPRINT");
    const onResult = jest.fn();
    const ref = { current: [[{ x: 0.5, y: 0.8, z: 0 }, { x: 0.5, y: 0.9, z: 0 }, { x: 0.5, y: 0.95, z: 0 }]] as any };
    render(<DrillController landmarksRef={ref} startRecordingCommandRef={{ current: jest.fn() }} onResult={onResult} />);
    await act(async () => { jest.advanceTimersByTime(64); });
    await act(async () => { triggerGo(); });
    ref.current = [[{ x: 0.6, y: 0.8, z: 0 }, { x: 0.5, y: 0.9, z: 0 }, { x: 0.5, y: 0.95, z: 0 }]];
    await act(async () => { jest.advanceTimersByTime(32); });
    expect(onResult).toHaveBeenCalledWith({ kind: "falseStart" });
    spy.mockRestore();
  });
});

describe("get-off angle", () => {
  it("getOffAngle: płasko = 0°, w górę rośnie", () => {
    expect(getOffAngle(0, 0.1, 4 / 3)).toBe(0);
    expect(getOffAngle(0.1 * (4 / 3), 0.1, 4 / 3)).toBe(45);
    expect(getOffAngle(-0.01, 0.1, 1)).toBeLessThan(0); // biodra poszły w dół
  });

  it("hipMid", () => {
    const lm: any[] = [];
    lm[23] = { x: 0.4, y: 0.6 }; lm[24] = { x: 0.6, y: 0.8 };
    expect(hipMid(lm)).toEqual({ x: 0.5, y: 0.7 });
    expect(hipMid([] as any)).toBeNull();
  });

  // Pełne 33 landmarki: zawodnik w stance, po snapie biodra idą do przodu i w górę.
  const body = (hipX: number, hipY: number) => {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
    lm[11] = lm[12] = { x: hipX + 0.25, y: 0.62, z: 0, visibility: 1 };
    lm[23] = { x: hipX, y: hipY, z: 0.1, visibility: 1 };
    lm[24] = { x: hipX, y: hipY, z: 0, visibility: 1 };
    lm[15] = lm[16] = { x: hipX + 0.27, y: 0.88, z: 0, visibility: 1 };
    lm[27] = lm[28] = { x: hipX, y: 0.9, z: 0, visibility: 1 };
    return [lm];
  };

  it.each([
    [0.62, "low ✓"],
    [0.45, "popped up"],
  ])("ocenia pierwszy krok (biodra po wyjściu na y=%s)", async (endY, text) => {
    jest.useFakeTimers();
    (settings.getTreshold as jest.Mock).mockReturnValue(0.05);
    (settings.getMode as jest.Mock).mockReturnValue("DLINE");
    const real = jest.requireActual("./footballDrillUtils");
    (footballUtils.process_football_landmarks as jest.Mock).mockImplementation(real.process_football_landmarks);
    let triggerGo: () => void = () => {};
    const spy = jest.spyOn(DRILL_STRATEGIES, "DLINE").mockImplementation((cb) => {
      triggerGo = cb;
    });
    const onResult = jest.fn();
    const ref = { current: body(0.3, 0.62) as any };
    render(<DrillController landmarksRef={ref} startRecordingCommandRef={{ current: jest.fn() }} onResult={onResult} />);
    await act(async () => { jest.advanceTimersByTime(100); });
    await act(async () => { triggerGo(); });
    await act(async () => { jest.advanceTimersByTime(200); });
    ref.current = body(0.37, 0.6);
    await act(async () => { jest.advanceTimersByTime(50); });
    ref.current = body(0.5, endY);
    await act(async () => { jest.advanceTimersByTime(50); });

    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ kind: "ok", angle: expect.any(Number) }));
    expect(screen.getByText(new RegExp(text))).toBeTruthy();
    spy.mockRestore();
    jest.useRealTimers();
  });
});

describe("block reads", () => {
  // Zawodnik przodem do kamery, ręka na ziemi (nadgarstki przy kostkach).
  const front = (lAnkDx = 0) => {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
    lm[11] = { x: 0.55, y: 0.45, z: 0, visibility: 1 };
    lm[12] = { x: 0.45, y: 0.45, z: 0, visibility: 1 };
    lm[23] = { x: 0.54, y: 0.6, z: 0.1, visibility: 1 };
    lm[24] = { x: 0.46, y: 0.6, z: 0, visibility: 1 };
    lm[15] = lm[16] = { x: 0.5, y: 0.88, z: 0, visibility: 1 };
    lm[27] = { x: 0.56 + lAnkDx, y: 0.9, z: 0, visibility: 1 };
    lm[28] = { x: 0.44, y: 0.9, z: 0, visibility: 1 };
    return [lm];
  };

  it.each([
    ["DOWN", 0.0, 0.08, true], // inside foot -> inside
    ["REACH", 0.5, 0.08, false], // inside foot -> inside zamiast outside
  ])("na %s ocenia krok", async (call, rand, dx, correct) => {
    jest.useFakeTimers();
    (settings.getTreshold as jest.Mock).mockReturnValue(0.05);
    (settings.getMode as jest.Mock).mockReturnValue("DLINE");
    (settings.getConfig as jest.Mock).mockReturnValue({ dlineDrill: "READS", ballSide: "LEFT" });
    const real = jest.requireActual("./footballDrillUtils");
    (footballUtils.process_football_landmarks as jest.Mock).mockImplementation(real.process_football_landmarks);
    const randSpy = jest.spyOn(Math, "random").mockReturnValue(rand as number);
    let triggerGo: () => void = () => {};
    const spy = jest.spyOn(DRILL_STRATEGIES, "DLINE").mockImplementation((cb) => {
      triggerGo = cb;
    });
    const onResult = jest.fn();
    const onCall = jest.fn();
    const ref = { current: front() as any };
    render(<DrillController landmarksRef={ref} startRecordingCommandRef={{ current: jest.fn() }} onResult={onResult} onCall={onCall} />);
    await act(async () => { jest.advanceTimersByTime(100); });
    await act(async () => { triggerGo(); });
    expect(onCall).toHaveBeenCalledWith(call);
    await act(async () => { jest.advanceTimersByTime(200); });
    ref.current = front(dx as number);
    await act(async () => { jest.advanceTimersByTime(600); });

    expect(onResult).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "ok", read: expect.objectContaining({ call, correct }) })
    );
    spy.mockRestore();
    randSpy.mockRestore();
    (settings.getConfig as jest.Mock).mockReset();
    jest.useRealTimers();
  });
});

describe("hand strike check", () => {
  it("czeka na ocenę rąk i dokleja ją do wyniku", async () => {
    jest.useFakeTimers();
    (settings.getTreshold as jest.Mock).mockReturnValue(0.05);
    (settings.getMode as jest.Mock).mockReturnValue("DLINE");
    (settings.getConfig as jest.Mock).mockReturnValue({ dlineDrill: "SNAP", handCheck: true });
    const real = jest.requireActual("./footballDrillUtils");
    (footballUtils.process_football_landmarks as jest.Mock).mockImplementation(real.process_football_landmarks);
    let triggerGo: () => void = () => {};
    const spy = jest.spyOn(DRILL_STRATEGIES, "DLINE").mockImplementation((cb) => {
      triggerGo = cb;
    });
    const side = (hipX: number) => {
      const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
      lm[0] = { x: hipX + 0.32, y: 0.6, z: 0, visibility: 1 };
      lm[11] = lm[12] = { x: hipX + 0.25, y: 0.62, z: 0, visibility: 1 };
      lm[13] = lm[14] = { x: hipX + 0.26, y: 0.75, z: 0, visibility: 1 };
      lm[15] = lm[16] = { x: hipX + 0.27, y: 0.88, z: 0, visibility: 1 };
      lm[23] = { x: hipX, y: 0.62, z: 0.1, visibility: 1 };
      lm[24] = { x: hipX, y: 0.62, z: 0, visibility: 1 };
      lm[27] = lm[28] = { x: hipX, y: 0.9, z: 0, visibility: 1 };
      return [lm];
    };
    const onResult = jest.fn();
    const ref = { current: side(0.3) as any };
    render(<DrillController landmarksRef={ref} startRecordingCommandRef={{ current: jest.fn() }} onResult={onResult} />);
    await act(async () => { jest.advanceTimersByTime(100); });
    await act(async () => { triggerGo(); });
    await act(async () => { jest.advanceTimersByTime(200); });
    ref.current = side(0.5); // get-off bez uderzenia rękami
    await act(async () => { jest.advanceTimersByTime(100); });
    expect(onResult).not.toHaveBeenCalled(); // jeszcze czeka na ręce
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ kind: "ok", hands: expect.objectContaining({ struck: false }) }));
    expect(screen.getByText(/no strike detected/)).toBeTruthy();
    spy.mockRestore();
    (settings.getConfig as jest.Mock).mockReset();
    jest.useRealTimers();
  });
});

describe("auto drill z ustawienia kamery", () => {
  it("kamera z przodu przełącza D-line na BLOCK READS (po stabilnym odczycie)", async () => {
    jest.useFakeTimers();
    (settings.getTreshold as jest.Mock).mockReturnValue(0.05);
    (settings.getMode as jest.Mock).mockReturnValue("DLINE");
    (settings.getConfig as jest.Mock).mockReturnValue({ drillAuto: true, dlineDrill: "SNAP" });
    (settings.updateConfig as jest.Mock).mockClear();
    const real = jest.requireActual("./footballDrillUtils");
    (footballUtils.process_football_landmarks as jest.Mock).mockImplementation(real.process_football_landmarks);
    // stoi przodem (nadgarstki wysoko => nie w stance, IDLE)
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
    lm[11] = { x: 0.6, y: 0.4, z: 0, visibility: 1 };
    lm[12] = { x: 0.4, y: 0.4, z: 0, visibility: 1 };
    lm[23] = { x: 0.56, y: 0.6, z: 0.1, visibility: 1 };
    lm[24] = { x: 0.44, y: 0.6, z: 0, visibility: 1 };
    lm[15] = lm[16] = { x: 0.5, y: 0.55, z: 0, visibility: 1 };
    lm[27] = lm[28] = { x: 0.5, y: 0.9, z: 0, visibility: 1 };
    render(<DrillController landmarksRef={{ current: [lm] as any }} startRecordingCommandRef={{ current: jest.fn() }} />);

    await act(async () => { jest.advanceTimersByTime(600); });
    expect(settings.updateConfig).not.toHaveBeenCalled(); // za krótko, jeszcze nie stabilne
    await act(async () => { jest.advanceTimersByTime(1500); });
    expect(settings.updateConfig).toHaveBeenCalledWith({ dlineDrill: "READS" });
    (settings.getConfig as jest.Mock).mockReset();
    jest.useRealTimers();
  });
});
