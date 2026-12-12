import { z } from "zod";
import type { QuestionKind } from "@/lib/api/types";

const choiceSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().trim().min(1).max(200),
}).strict();

const choices = z.array(choiceSchema).min(1).max(50).refine(
  (items) => new Set(items.map((item) => item.id)).size === items.length,
  "Choice IDs must be unique",
);

const definitions = {
  short_text: {
    label: "Short text",
    config: z.object({ maxLength: z.number().int().min(1).max(500).optional() }).strict(),
    defaultConfig: () => ({}),
  },
  long_text: {
    label: "Long text",
    config: z.object({ maxLength: z.number().int().min(1).max(5000).optional() }).strict(),
    defaultConfig: () => ({}),
  },
  multiple_choice: {
    label: "Multiple choice",
    config: z.object({ choices, multiple: z.boolean().default(false), allowOther: z.boolean().default(false) }).strict(),
    defaultConfig: () => ({
      choices: [
        { id: crypto.randomUUID(), label: "Option 1" },
        { id: crypto.randomUUID(), label: "Option 2" },
      ],
      multiple: false,
      allowOther: false,
    }),
  },
  dropdown: {
    label: "Dropdown",
    config: z.object({ choices }).strict(),
    defaultConfig: () => ({ choices: [
      { id: crypto.randomUUID(), label: "Option 1" },
      { id: crypto.randomUUID(), label: "Option 2" },
    ] }),
  },
  email: { label: "Email", config: z.object({}).strict(), defaultConfig: () => ({}) },
  number: {
    label: "Number",
    config: z.object({ min: z.number().finite().optional(), max: z.number().finite().optional() })
      .strict().refine((value) => value.min === undefined || value.max === undefined || value.min <= value.max,
        { message: "Minimum cannot exceed maximum" }),
    defaultConfig: () => ({}),
  },
  yes_no: { label: "Yes / No", config: z.object({}).strict(), defaultConfig: () => ({}) },
  rating: {
    label: "Rating",
    config: z.object({ scale: z.number().int().min(3).max(10).default(5) }).strict(),
    defaultConfig: () => ({ scale: 5 }),
  },
} satisfies Record<QuestionKind, { label: string; config: z.ZodType; defaultConfig: () => object }>;

export const questionKinds = Object.keys(definitions) as QuestionKind[];
export const questionTypeRegistry = definitions;

export function validateQuestionConfig(kind: QuestionKind, value: unknown) {
  return questionTypeRegistry[kind].config.safeParse(value);
}
