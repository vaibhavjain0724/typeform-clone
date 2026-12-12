import { z } from "zod";
import type { PlayerField } from "@/lib/form-adapter";

export interface ValidationResult {
  valid: boolean;
  value?: unknown;
  error?: string;
}

const email = z.string().trim().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Hmm… that email address looks off");

export function validateAnswer(field: PlayerField, raw: unknown): ValidationResult {
  const empty = raw === undefined || raw === null || raw === "" || (Array.isArray(raw) && raw.length === 0);
  if (empty) {
    return field.validations?.required
      ? { valid: false, error: Array.isArray(raw) ? "Oops! Please make a selection" : "Please fill this in" }
      : { valid: true, value: undefined };
  }

  let schema: z.ZodType = z.unknown();
  switch (field.type) {
    case "short_text":
      schema = z.string().trim().max(field.validations?.max_length ?? 500, "Your answer is too long");
      break;
    case "long_text":
      schema = z.string().trim().max(field.validations?.max_length ?? 5000, "Your answer is too long");
      break;
    case "email":
      schema = email;
      break;
    case "number":
      schema = z.coerce.number().int("Enter a whole number").min(0, "Enter a positive number").max(999999999999999, "Enter a number with no more than 15 digits").refine(
        (value) => field.validations?.min === undefined || value >= field.validations.min,
        `Enter a number greater than or equal to ${field.validations?.min}`,
      ).refine(
        (value) => field.validations?.max === undefined || value <= field.validations.max,
        `Enter a number less than or equal to ${field.validations?.max}`,
      );
      break;
    case "yes_no":
      schema = z.boolean();
      break;
    case "rating": {
      const scale = field.properties?.steps ?? 5;
      schema = z.number().int().min(1, "Choose a rating from 1 to " + scale).max(scale, "Choose a rating from 1 to " + scale);
      break;
    }
    case "dropdown": {
      const refs = field.properties?.choices?.map((choice) => choice.ref) ?? [];
      schema = z.string().refine((value) => refs.includes(value), "Choose one of the available options");
      break;
    }
    case "multiple_choice": {
      const refs = field.properties?.choices?.map((choice) => choice.ref) ?? [];
      if (field.properties?.allow_other_choice && typeof raw === "object" && raw !== null && "other" in raw) {
        schema = z.object({ other: z.string().trim().min(1, "Please fill this in").max(500) });
      } else if (field.properties?.allow_multiple_selection) {
        schema = z.array(z.string()).min(1, "Oops! Please make a selection").refine(
          (values) => new Set(values).size === values.length && values.every((value) => refs.includes(value)),
          "Choose from the available options",
        );
      } else {
        schema = z.string().refine((value) => refs.includes(value), "Choose one of the available options");
      }
      break;
    }
  }
  const result = schema.safeParse(raw);
  return result.success
    ? { valid: true, value: result.data }
    : { valid: false, error: result.error.issues[0]?.message ?? "Please check your answer" };
}

export function validateAll(fields: PlayerField[], answers: Record<string, unknown>) {
  const clean: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const result = validateAnswer(field, answers[field.ref]);
    if (result.valid && result.value !== undefined) clean[field.ref] = result.value;
    else if (!result.valid) errors[field.ref] = result.error ?? "Please check your answer";
  }
  return { clean, errors };
}
