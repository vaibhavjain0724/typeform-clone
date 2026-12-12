import type { PlayerTheme } from "@/lib/form-adapter";

const radiusMap = { none: "0px", small: "4px", large: "12px" } as const;
const fieldSizes = {
  small: { title: "20px", mobile: "18px", description: "16px", descriptionMobile: "14px", answer: "24px", answerMobile: "20px", choice: "18px", choiceMobile: "16px" },
  medium: { title: "24px", mobile: "20px", description: "16px", descriptionMobile: "15px", answer: "30px", answerMobile: "24px", choice: "20px", choiceMobile: "18px" },
  large: { title: "28px", mobile: "22px", description: "18px", descriptionMobile: "16px", answer: "36px", answerMobile: "28px", choice: "22px", choiceMobile: "20px" },
} as const;
const screenSizes = { small: ["20px", "18px", "22px"], medium: ["24px", "20px", "26px"], large: ["28px", "22px", "32px"] } as const;

function contrastRatio(foreground: string, background: string) {
  const lum = (hex: string) => {
    const value = hex.replace("#", "");
    if (!/^[\da-f]{6}$/i.test(value)) return 0;
    const channels = value.match(/.{2}/g)!.map((part) => parseInt(part, 16) / 255).map((c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return .2126 * channels[0]! + .7152 * channels[1]! + .0722 * channels[2]!;
  };
  const [a, b] = [lum(foreground), lum(background)].sort((x, y) => y - x);
  return (a + .05) / (b + .05);
}

export function applyTheme(theme: PlayerTheme) {
  const root = document.documentElement;
  root.style.setProperty("--q", theme.colors.question);
  root.style.setProperty("--a", theme.colors.answer);
  root.style.setProperty("--btn", theme.colors.button);
  const whiteContrast = contrastRatio("#ffffff", theme.colors.button);
  const blackContrast = contrastRatio("#000000", theme.colors.button);
  const configuredContrast = contrastRatio(theme.colors.buttonText, theme.colors.button);
  const buttonText = configuredContrast >= 4.5 ? theme.colors.buttonText : whiteContrast >= blackContrast ? "#ffffff" : "#000000";
  root.style.setProperty("--btn-text", buttonText);
  root.style.setProperty("--button-fill", theme.hasTransparentButton ? "transparent" : theme.colors.button);
  root.style.setProperty("--button-text", theme.hasTransparentButton ? theme.colors.button : buttonText);
  root.style.setProperty("--button-border", theme.hasTransparentButton ? `2px solid ${theme.colors.button}` : "0");
  root.style.setProperty("--bg", theme.colors.background);
  root.style.setProperty("--radius", radiusMap[theme.roundedCorners]);
  root.style.setProperty("--font", theme.font);
  const href = theme.background?.href;
  root.style.setProperty("--bg-image", href?.startsWith("https://") ? `url(${JSON.stringify(href)})` : "none");
  const brightness = theme.background?.brightness ?? 0;
  root.style.setProperty("--bg-overlay", brightness < 0 ? `rgba(0,0,0,${Math.abs(brightness)})` : `rgba(255,255,255,${brightness})`);
  root.style.setProperty("--bg-repeat", theme.background?.layout === "repeat" ? "repeat" : "no-repeat");
  root.style.setProperty("--bg-size", theme.background?.layout === "fullscreen" ? "cover" : "auto");
  root.style.setProperty("--fields-align", theme.fields.alignment);
  root.style.setProperty("--choice-justify", theme.fields.alignment === "center" ? "center" : "start");
  root.style.setProperty("--fields-justify", theme.fields.alignment === "center" ? "center" : "flex-start");
  root.style.setProperty("--screens-align", theme.screens.alignment);
  const fieldSize = fieldSizes[theme.fields.fontSize];
  const screenSize = screenSizes[theme.screens.fontSize];
  root.style.setProperty("--question-size", fieldSize.title);
  root.style.setProperty("--question-mobile-size", fieldSize.mobile);
  root.style.setProperty("--description-size", fieldSize.description);
  root.style.setProperty("--description-mobile-size", fieldSize.descriptionMobile);
  root.style.setProperty("--answer-size", fieldSize.answer);
  root.style.setProperty("--answer-mobile-size", fieldSize.answerMobile);
  root.style.setProperty("--choice-size", fieldSize.choice);
  root.style.setProperty("--choice-mobile-size", fieldSize.choiceMobile);
  root.style.setProperty("--screen-title-size", screenSize[0]);
  root.style.setProperty("--screen-title-mobile-size", screenSize[1]);
  if (process.env.NODE_ENV !== "production" && configuredContrast < 4.5) {
    console.warn("Theme button colors do not meet WCAG AA contrast (4.5:1).");
  }
}
