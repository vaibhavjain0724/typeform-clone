import { create } from "zustand";
import type { FormDetail, Question } from "@/lib/api/types";

export type SaveStatus = "saved" | "saving" | "error";

interface BuilderState {
  form: FormDetail | null;
  selectedQuestionId: number | null;
  saveStatus: SaveStatus;
  hydrate: (form: FormDetail) => void;
  updateForm: (patch: Partial<Pick<FormDetail, "title" | "settings" | "status" | "slug" | "has_unpublished_changes">>) => void;
  updateQuestion: (id: number, patch: Partial<Question>) => void;
  addQuestion: (question: Question) => void;
  removeQuestion: (id: number) => void;
  restoreQuestion: (question: Question) => void;
  duplicateQuestion: (question: Question) => void;
  reorderQuestions: (ids: number[]) => void;
  selectQuestion: (id: number | null) => void;
  setSaveStatus: (status: SaveStatus) => void;
}

export const useBuilderStore = create<BuilderState>((set) => ({
  form: null,
  selectedQuestionId: null,
  saveStatus: "saved",
  hydrate: (form) => set({ form, selectedQuestionId: form.questions[0]?.id ?? null, saveStatus: "saved" }),
  updateForm: (patch) => set((state) => ({ form: state.form ? { ...state.form, ...patch } : null })),
  updateQuestion: (id, patch) => set((state) => ({ form: state.form ? {
    ...state.form, questions: state.form.questions.map((question) => question.id === id ? { ...question, ...patch } : question),
  } : null })),
  addQuestion: (question) => set((state) => ({ form: state.form ? { ...state.form,
    questions: [...state.form.questions, question].sort((a, b) => a.position - b.position),
  } : null, selectedQuestionId: question.id })),
  removeQuestion: (id) => set((state) => {
    if (!state.form) return state;
    const questions = state.form.questions.filter((question) => question.id !== id);
    return { form: { ...state.form, questions }, selectedQuestionId: state.selectedQuestionId === id ? questions[0]?.id ?? null : state.selectedQuestionId };
  }),
  restoreQuestion: (question) => set((state) => ({ form: state.form ? { ...state.form,
    questions: [...state.form.questions, question].sort((a, b) => a.position - b.position),
    } : null })),
  duplicateQuestion: (question) => set((state) => ({ form: state.form ? { ...state.form,
    questions: [...state.form.questions, question].sort((a, b) => a.position - b.position),
    } : null, selectedQuestionId: question.id })),
  reorderQuestions: (ids) => set((state) => {
    if (!state.form) return state;
    const order = new Map(ids.map((id, position) => [id, position]));
    return { form: { ...state.form, questions: [...state.form.questions].map((question) => ({ ...question, position: order.get(question.id) ?? question.position })).sort((a, b) => a.position - b.position) } };
  }),
  selectQuestion: (id) => set({ selectedQuestionId: id }),
  setSaveStatus: (saveStatus) => set({ saveStatus }),
}));
