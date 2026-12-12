import type { ComponentType } from "react";
import type { PlayerField } from "@/lib/form-adapter";
import type { QuestionKind } from "@/lib/api/types";
import { DropdownControl, MultipleChoiceControl, RatingControl, TextControl, YesNoControl, type RespondProps } from "./Controls";

const responderRegistry: Record<QuestionKind, ComponentType<RespondProps>> = {
  short_text: (props) => <TextControl {...props} />,
  long_text: (props) => <TextControl {...props} multiline />,
  email: (props) => <TextControl {...props} inputType="email" />,
  number: (props) => <TextControl {...props} inputType="number" />,
  multiple_choice: MultipleChoiceControl,
  dropdown: DropdownControl,
  yes_no: YesNoControl,
  rating: RatingControl,
};

export function QuestionField(props: RespondProps) {
  const Component = responderRegistry[props.field.type as QuestionKind];
  return <Component {...props} />;
}

export function getFieldLabel(field: PlayerField) {
  return field.title;
}
