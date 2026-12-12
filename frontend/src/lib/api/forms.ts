import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiDownload, apiRequest } from "./client";
import type {
  FormCreateInput,
  FormDetail,
  FormListParams,
  FormPage,
  FormSummary,
  FormUpdateInput,
  Question,
  QuestionKind,
  QuestionUpdateInput,
  ResponseProgressInput,
  ResponseStartInput,
  FormSummaryResult,
  PublishedForm,
  PublicFormData,
  ResponseDetail,
  ResponsePage,
  SubmissionInput,
  SubmissionResult,
} from "./types";

export const formKeys = {
  all: ["forms"] as const,
  list: (params: FormListParams) => ["forms", "list", params] as const,
  detail: (id: number) => ["forms", "detail", id] as const,
};

function toQuery(params: FormListParams): string {
  const query = new URLSearchParams();
  if (params.q) query.set("q", params.q);
  if (params.sort) query.set("sort", params.sort);
  if (params.cursor) query.set("cursor", params.cursor);
  if (params.limit !== undefined) query.set("limit", String(params.limit));
  const value = query.toString();
  return value ? `?${value}` : "";
}

export const formApi = {
  list: (params: FormListParams = {}) => apiRequest<FormPage>(`/api/forms${toQuery(params)}`),
  get: (id: number) => apiRequest<FormDetail>(`/api/forms/${id}`),
  create: (input: FormCreateInput) => apiRequest<FormSummary>("/api/forms", {
    method: "POST", body: JSON.stringify(input),
  }),
  update: (id: number, input: FormUpdateInput) => apiRequest<FormDetail>(`/api/forms/${id}`, {
    method: "PATCH", body: JSON.stringify(input),
  }),
  remove: (id: number) => apiRequest<void>(`/api/forms/${id}`, { method: "DELETE" }),
  duplicate: (id: number) => apiRequest<FormDetail>(`/api/forms/${id}/duplicate`, { method: "POST" }),
  addQuestion: (id: number, type: QuestionKind) => apiRequest<Question>(`/api/forms/${id}/questions`, {
    method: "POST", body: JSON.stringify({ type }),
  }),
  updateQuestion: (formId: number, questionId: number, input: QuestionUpdateInput) =>
    apiRequest<Question>(`/api/forms/${formId}/questions/${questionId}`, {
      method: "PATCH", body: JSON.stringify(input),
    }),
  removeQuestion: (formId: number, questionId: number) =>
    apiRequest<void>(`/api/forms/${formId}/questions/${questionId}`, { method: "DELETE" }),
  restoreQuestion: (formId: number, questionId: number) =>
    apiRequest<Question>(`/api/forms/${formId}/questions/${questionId}/restore`, { method: "POST" }),
  duplicateQuestion: (formId: number, questionId: number) =>
    apiRequest<Question>(`/api/forms/${formId}/questions/${questionId}/duplicate`, { method: "POST" }),
  reorderQuestions: (formId: number, questionIds: number[]) =>
    apiRequest<Question[]>(`/api/forms/${formId}/questions/order`, {
      method: "PUT", body: JSON.stringify({ question_ids: questionIds }),
    }),
  publish: (id: number) => apiRequest<PublishedForm>(`/api/forms/${id}/publish`, { method: "POST" }),
  unpublish: (id: number) => apiRequest<void>(`/api/forms/${id}/unpublish`, { method: "POST" }),
  responses: (id: number, cursor?: string) => {
    const params = new URLSearchParams();
    if (cursor) params.set("cursor", cursor);
    return apiRequest<ResponsePage>(`/api/forms/${id}/responses${params.size ? `?${params}` : ""}`);
  },
  response: (formId: number, responseId: number) =>
    apiRequest<ResponseDetail>(`/api/forms/${formId}/responses/${responseId}`),
  exportResponses: (id: number) => apiDownload(`/api/forms/${id}/export.csv`, `form-${id}-responses.csv`),
  summary: (id: number) => apiRequest<FormSummaryResult>(`/api/forms/${id}/summary`),
  publicForm: (slug: string) => apiRequest<PublicFormData>(`/api/public/forms/${encodeURIComponent(slug)}`),
  startResponse: (slug: string, input: ResponseStartInput) => apiRequest<{ response_id: number; started_at: string }>(
    `/api/public/forms/${encodeURIComponent(slug)}/responses/start`, { method: "POST", body: JSON.stringify(input) }),
  saveResponseProgress: (slug: string, input: ResponseProgressInput) => apiRequest<{ response_id: number; saved_answers: number }>(
    `/api/public/forms/${encodeURIComponent(slug)}/responses/progress`, { method: "PUT", body: JSON.stringify(input) }),
  submit: (slug: string, input: SubmissionInput) => apiRequest<SubmissionResult>(
    `/api/public/forms/${encodeURIComponent(slug)}/responses`, { method: "POST", body: JSON.stringify(input) }),
};

export function useForms(params: FormListParams = {}) {
  return useQuery({ queryKey: formKeys.list(params), queryFn: () => formApi.list(params) });
}

export function useForm(id: number) {
  return useQuery({ queryKey: formKeys.detail(id), queryFn: () => formApi.get(id), enabled: Number.isInteger(id) && id > 0 });
}

export function useCreateForm() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: formApi.create, onSuccess: () => queryClient.invalidateQueries({ queryKey: formKeys.all }) });
}

export function useUpdateForm(id: number) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: (input: FormUpdateInput) => formApi.update(id, input),
    onSuccess: (form) => {
      queryClient.setQueryData(formKeys.detail(id), form);
      return queryClient.invalidateQueries({ queryKey: formKeys.all });
    },
  });
}
