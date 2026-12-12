export type RunnerStatus = "welcome" | "question" | "submitting" | "ending";

export interface RunnerState {
  status: RunnerStatus;
  index: number;
  dir: 1 | -1;
  answers: Record<string, unknown>;
  errors: Record<string, string>;
}

export type RunnerAction =
  | { type: "START" }
  | { type: "ANSWER"; ref: string; value: unknown }
  | { type: "COMMIT"; ref?: string; value?: unknown; error?: string; last?: boolean }
  | { type: "GO"; to: number }
  | { type: "SET_ERRORS"; errors: Record<string, string>; firstIndex: number }
  | { type: "RESTORE"; index: number; answers: Record<string, unknown>; status: "welcome" | "question" }
  | { type: "SUBMIT_DONE" }
  | { type: "SUBMIT_FAILED"; errors?: Record<string, string>; firstIndex?: number };

export function initialRunnerState(hasWelcome: boolean): RunnerState {
  return { status: hasWelcome ? "welcome" : "question", index: 0, dir: 1, answers: {}, errors: {} };
}

export function runnerReducer(state: RunnerState, action: RunnerAction): RunnerState {
  switch (action.type) {
    case "START":
      return { ...state, status: "question", dir: 1 };
    case "ANSWER": {
      const errors = { ...state.errors };
      delete errors[action.ref];
      return { ...state, answers: { ...state.answers, [action.ref]: action.value }, errors };
    }
    case "COMMIT":
      if (action.error && action.ref) return { ...state, errors: { ...state.errors, [action.ref]: action.error } };
      return {
        ...state,
        answers: action.ref && action.value !== undefined ? { ...state.answers, [action.ref]: action.value } : state.answers,
        errors: action.ref ? Object.fromEntries(Object.entries(state.errors).filter(([ref]) => ref !== action.ref)) : state.errors,
        status: action.last ? "submitting" : "question",
        index: action.last ? state.index : state.index + 1,
        dir: 1,
      };
    case "GO":
      return { ...state, status: "question", index: Math.max(0, action.to), dir: action.to < state.index ? -1 : 1 };
    case "SET_ERRORS":
      return { ...state, status: "question", index: action.firstIndex, errors: action.errors, dir: -1 };
    case "RESTORE":
      return { ...state, status: action.status, index: action.index, answers: action.answers, dir: 1 };
    case "SUBMIT_DONE":
      return { ...state, status: "ending", errors: {}, dir: 1 };
    case "SUBMIT_FAILED":
      return { ...state, status: "question", errors: action.errors ?? {},
        index: action.firstIndex ?? state.index, dir: -1 };
  }
}
