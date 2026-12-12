import type { QuestionKind } from "./api/types";

type PlayerFieldType = QuestionKind;

export interface PlayerField {
  ref: string;
  type: PlayerFieldType;
  title: string;
  properties?: {
    description?: string;
    choices?: { ref: string; label: string }[];
    allow_multiple_selection?: boolean;
    allow_other_choice?: boolean;
    steps?: number;
  };
  validations?: { required?: boolean; max_length?: number; min?: number; max?: number };
}

export interface BackendQuestionForPlayer {
  id: number;
  position?: number;
  type: QuestionKind;
  title: string;
  description: string | null;
  required: boolean;
  config: Record<string, unknown>;
}

export interface BackendFormForPlayer {
  title: string;
  settings: Record<string, unknown>;
  questions: BackendQuestionForPlayer[];
}

export interface PlayerScreen {
  ref: string;
  title: string;
  properties?: { description?: string; show_button?: boolean; button_text?: string };
}

export interface PlayerTheme {
  colors: { question: string; answer: string; button: string; background: string; buttonText: string };
  font: string;
  fields: { alignment: "left" | "center"; fontSize: "small" | "medium" | "large" };
  screens: { alignment: "left" | "center"; fontSize: "small" | "medium" | "large" };
  roundedCorners: "none" | "small" | "large";
  hasTransparentButton: boolean;
  background?: { href?: string; layout: "fullscreen" | "repeat" | "no-repeat"; brightness: number };
}

export interface PlayerFormDefinition {
  title: string;
  theme: PlayerTheme;
  settings: { showProgressBar: boolean; showNavArrows: boolean; showLetters: boolean };
  welcome_screens: PlayerScreen[];
  fields: PlayerField[];
  thankyou_screens: PlayerScreen[];
}

const defaultTheme: PlayerTheme = {
  colors: {
    question: "#3D3D3D",
    answer: "#352C37",
    button: "#352C37",
    background: "#FFFFFF",
    buttonText: "#FFFFFF",
  },
  font: '"Source Sans 3", "Source Sans Pro", system-ui, sans-serif',
  fields: { alignment: "left", fontSize: "medium" },
  screens: { alignment: "center", fontSize: "small" },
  roundedCorners: "small",
  hasTransparentButton: false,
};

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function colorValue(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function relativeLuminance(hex: string): number | undefined {
  const normalized = hex.replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(normalized)) return undefined;
  const channels = normalized.match(/.{2}/g)?.map((part) => parseInt(part, 16) / 255) ?? [];
  const linear = channels.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function accessibleButtonColor(accent: string): string {
  const rgb = accent.replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(rgb)) return defaultTheme.colors.button;
  let channels = rgb.match(/.{2}/g)!.map((part) => parseInt(part, 16));
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const color = `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
    const luminance = relativeLuminance(color);
    if (luminance !== undefined && 1.05 / (luminance + 0.05) >= 4.5) return color;
    channels = channels.map((channel) => channel * 0.9);
  }
  return defaultTheme.colors.button;
}

function accessibleForeground(candidate: string, background: string): string {
  const original = candidate.replace(/^#/, "").match(/.{2}/g)?.map((part) => parseInt(part, 16));
  const bgLuminance = relativeLuminance(background);
  if (!original || bgLuminance === undefined) return candidate;
  const contrast = (color: string) => {
    const luminance = relativeLuminance(color);
    return luminance === undefined ? 0 : (Math.max(luminance, bgLuminance) + 0.05) / (Math.min(luminance, bgLuminance) + 0.05);
  };
  if (contrast(candidate) >= 4.5) return candidate;
  const blackWins = contrast("#000000") >= contrast("#ffffff");
  const endpoint = blackWins ? 0 : 255;
  for (let amount = 0.05; amount <= 1; amount += 0.05) {
    const adjusted = `#${original.map((channel) => Math.round(channel + (endpoint - channel) * amount).toString(16).padStart(2, "0")).join("")}`;
    if (contrast(adjusted) >= 4.5) return adjusted;
  }
  return blackWins ? "#000000" : "#ffffff";
}

function fieldFromQuestion(question: BackendQuestionForPlayer): PlayerField {
  const config = question.config;
  const field: PlayerField = {
    ref: String(question.id),
    type: question.type,
    title: question.title,
    properties: {},
    validations: { required: question.required },
  };
  if (question.description) field.properties!.description = question.description;
  if (typeof config.maxLength === "number") field.validations!.max_length = config.maxLength;
  if (typeof config.min === "number") field.validations!.min = config.min;
  if (typeof config.max === "number") field.validations!.max = config.max;
  if (typeof config.scale === "number") field.properties!.steps = config.scale;
  if (question.type === "multiple_choice" || question.type === "dropdown") {
    const configuredChoices = Array.isArray(config.choices) ? config.choices : [];
    field.properties!.choices = configuredChoices.flatMap((item) => {
      const choice = record(item);
      return typeof choice.id === "string" && typeof choice.label === "string"
        ? [{ ref: choice.id, label: choice.label }]
        : [];
    });
  }
  if (question.type === "multiple_choice") {
    field.properties!.allow_multiple_selection = config.multiple === true;
    field.properties!.allow_other_choice = config.allowOther === true;
  }
  if (Object.keys(field.properties!).length === 0) delete field.properties;
  return field;
}

function screenFromSettings(ref: string, value: unknown, fallbackTitle: string): PlayerScreen {
  const screenSettings = record(value);
  const screen: PlayerScreen = {
    ref,
    title: stringValue(screenSettings.title, fallbackTitle),
    properties: {
      description: typeof screenSettings.description === "string" ? screenSettings.description : undefined,
      show_button: screenSettings.enabled !== false,
      button_text: typeof screenSettings.button === "string" ? screenSettings.button : undefined,
    },
  };
  return screen;
}

export function toPlayerForm(form: BackendFormForPlayer): PlayerFormDefinition {
  const welcome = record(form.settings.welcome);
  const thankYou = record(form.settings.thank_you);
  const themeSettings = record(form.settings.theme);
  const colors = record(themeSettings.colors);
  const accent = stringValue(themeSettings.accent, defaultTheme.colors.answer);
  const settings = record(form.settings);

  return {
    title: form.title,
    theme: {
      ...defaultTheme,
      colors: {
        question: accessibleForeground(colorValue(colors.question ?? themeSettings.question, defaultTheme.colors.question), colorValue(colors.background, defaultTheme.colors.background)),
        answer: accessibleForeground(accessibleButtonColor(colorValue(colors.answer, colorValue(accent, defaultTheme.colors.answer))), colorValue(colors.background, defaultTheme.colors.background)),
        button: accessibleButtonColor(colorValue(colors.button, colorValue(accent, defaultTheme.colors.button))),
        background: colorValue(colors.background, defaultTheme.colors.background),
        buttonText: colorValue(colors.buttonText, defaultTheme.colors.buttonText),
      },
      font: stringValue(themeSettings.font, defaultTheme.font).includes(",")
        ? stringValue(themeSettings.font, defaultTheme.font)
        : `${stringValue(themeSettings.font, defaultTheme.font)}, system-ui, sans-serif`,
      fields: {
        alignment: themeSettings.fields && record(themeSettings.fields).alignment === "center" ? "center" : "left",
        fontSize: ["small", "large"].includes(String(record(themeSettings.fields).fontSize))
          ? record(themeSettings.fields).fontSize as "small" | "large" : "medium",
      },
      screens: {
        alignment: themeSettings.screens && record(themeSettings.screens).alignment === "left" ? "left" : "center",
        fontSize: ["small", "large"].includes(String(record(themeSettings.screens).fontSize))
          ? record(themeSettings.screens).fontSize as "small" | "large" : "medium",
      },
      roundedCorners: ["none", "large"].includes(String(themeSettings.roundedCorners))
        ? themeSettings.roundedCorners as "none" | "large" : "small",
      hasTransparentButton: themeSettings.hasTransparentButton === true,
      background: {
        href: typeof record(themeSettings.background).href === "string" ? record(themeSettings.background).href as string : undefined,
        layout: ["repeat", "no-repeat"].includes(String(record(themeSettings.background).layout))
          ? record(themeSettings.background).layout as "repeat" | "no-repeat" : "fullscreen",
        brightness: typeof record(themeSettings.background).brightness === "number"
          ? Math.max(-1, Math.min(1, record(themeSettings.background).brightness as number)) : 0,
      },
    },
    settings: {
      showProgressBar: settings.showProgressBar !== false,
      showNavArrows: settings.showNavArrows !== false,
      showLetters: settings.showLetters !== false,
    },
    welcome_screens: welcome.enabled === true
      ? [screenFromSettings("welcome", welcome, "Welcome")]
      : [],
    fields: [...form.questions].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map(fieldFromQuestion),
    thankyou_screens: [screenFromSettings("thank-you", thankYou, "Thanks for your response!")],
  };
}
