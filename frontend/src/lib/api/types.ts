export type QuestionKind =
  | "short_text"
  | "long_text"
  | "multiple_choice"
  | "dropdown"
  | "email"
  | "number"
  | "yes_no"
  | "rating";

export type FormStatus = "draft" | "published";
export type QuestionConfig = Record<string, unknown>;
export type FormSettings = Record<string, unknown>;

export interface FormSummary {
  id: number;
  title: string;
  status: FormStatus;
  slug: string | null;
  response_count: number;
  created_at: string;
  updated_at: string;
}

export interface Question {
  id: number;
  form_id: number;
  position: number;
  type: QuestionKind;
  title: string;
  description: string | null;
  required: boolean;
  config: QuestionConfig;
}

export interface FormDetail extends FormSummary {
  settings: FormSettings;
  questions: Question[];
  has_unpublished_changes: boolean;
}

export interface FormPage {
  items: FormSummary[];
  next_cursor: string | null;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    request_id: string;
    fields?: Record<string, string>;
  };
}

export interface FormListParams {
  q?: string;
  sort?: "updated" | "created" | "responses";
  cursor?: string;
  limit?: number;
}

export interface FormCreateInput {
  title?: string;
  settings?: FormSettings;
}

export interface FormUpdateInput {
  title?: string | null;
  settings?: FormSettings | null;
}

export interface QuestionUpdateInput {
  title?: string | null;
  description?: string | null;
  required?: boolean | null;
  config?: QuestionConfig | null;
}

export interface PublishedForm {
  form_id: number;
  status: "published";
  slug: string;
  public_url: string;
  version: number;
}

export interface PublicFormData {
  version: number;
  snapshot: {
    form_id: number;
    version: number;
    title: string;
    settings: FormSettings;
    questions: SnapshotQuestion[];
  };
}

export type SnapshotQuestion = Pick<Question, "id" | "type" | "title" | "description" | "required" | "config">;

export interface SubmissionInput {
  idempotency_key: string;
  version: number;
  answers: Record<string, unknown>;
  website?: string;
}

export interface SubmissionResult {
  response_id: number;
  completed_at: string;
}

export interface ResponseStartInput {
  idempotency_key: string;
  version: number;
}

export interface ResponseStartResult {
  response_id: number;
  started_at: string;
}

export interface ResponseProgressInput extends ResponseStartInput {
  answers: Record<string, unknown>;
}

export interface ResponseItem {
  id: number;
  completed_at: string;
  answers: Record<string, unknown>;
}

export interface ResponsePage {
  items: ResponseItem[];
  next_cursor: string | null;
}

export interface ResponseDetail {
  id: number;
  version: number;
  completed_at: string;
  snapshot: PublicFormData["snapshot"];
  answers: Record<string, unknown>;
}

export interface QuestionSummary {
  question_id: number;
  type: QuestionKind;
  title: string;
  answered: number;
  buckets: { key: string; label: string; count: number; pct: number }[];
  average: number | null;
  recent: unknown[];
}

export interface FormSummaryResult {
  form_id: number;
  response_count: number;
  starts: number;
  completions: number;
  dropoffs: number;
  completion_rate: number;
  questions: QuestionSummary[];
}
