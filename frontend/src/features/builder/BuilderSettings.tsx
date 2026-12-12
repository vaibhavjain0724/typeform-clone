"use client";

import type { FormSettings } from "@/lib/api/types";
import styles from "./Builder.module.css";

type Settings = Record<string, unknown>;
function object(value: unknown): Settings { return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Settings : {}; }
function text(value: unknown, fallback = ""): string { return typeof value === "string" ? value : fallback; }

export function BuilderSettings({ settings: rawSettings, section, onChange }: { settings: FormSettings; section: "design" | "ending"; onChange: (settings: FormSettings) => void }) {
  const settings = object(rawSettings);
  const theme = object(settings.theme);
  const welcome = object(settings.welcome);
  const thankYou = object(settings.thank_you);
  function updateTop(key: string, value: unknown) { onChange({ ...settings, [key]: value }); }
  function updateNested(key: string, values: Settings) { onChange({ ...settings, [key]: { ...object(settings[key]), ...values } }); }
  function updateTheme(key: string, value: unknown) { updateNested("theme", { [key]: value }); }
  function updateThemeColors(key: string, value: unknown) {
    updateNested("theme", { colors: { ...object(theme.colors), [key]: value } });
  }

  if (section === "design") return <div className={styles.builderSettings}>
    <h2>Theme</h2><p>Choose the color and presentation for your respondent experience.</p>
    {([["question", "Question text", "#303936"], ["answer", "Answer and accent", "#287e78"], ["button", "Button", "#246f69"], ["background", "Background", "#ffffff"], ["buttonText", "Button text", "#ffffff"]] as const).map(([key, label, fallback]) => {
      const value = text(object(theme.colors)[key], fallback);
      const valid = /^#[0-9a-f]{6}$/i.test(value);
      return <label className={styles.settingField} key={key}><span>{label}</span><div className={styles.colorField}><input aria-label={`${label} color`} type="color" value={valid ? value : fallback} onChange={(event) => updateThemeColors(key, event.target.value)} /><input aria-label={`${label} hex value`} value={value} maxLength={7} onChange={(event) => updateThemeColors(key, event.target.value)} /></div></label>;
    })}
    <label className={styles.settingField}><span>Font family</span><select value={text(theme.font, "system-ui, sans-serif")} onChange={(event) => updateTheme("font", event.target.value)}><option value="system-ui, sans-serif">System sans</option><option value="Georgia, serif">Serif</option><option value="ui-monospace, monospace">Monospace</option></select></label>
    <label className={styles.settingField}><span>Question alignment</span><select value={text(object(theme.fields).alignment, "left")} onChange={(event) => updateTheme("fields", { ...object(theme.fields), alignment: event.target.value })}><option value="left">Left</option><option value="center">Center</option></select></label>
    <label className={styles.settingField}><span>Question size</span><select value={text(object(theme.fields).fontSize, "medium")} onChange={(event) => updateTheme("fields", { ...object(theme.fields), fontSize: event.target.value })}><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></label>
    <label className={styles.settingField}><span>Welcome and ending alignment</span><select value={text(object(theme.screens).alignment, "center")} onChange={(event) => updateTheme("screens", { ...object(theme.screens), alignment: event.target.value })}><option value="left">Left</option><option value="center">Center</option></select></label>
    <label className={styles.settingField}><span>Welcome and ending size</span><select value={text(object(theme.screens).fontSize, "medium")} onChange={(event) => updateTheme("screens", { ...object(theme.screens), fontSize: event.target.value })}><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></label>
    <label className={styles.settingField}><span>Corner radius</span><select value={text(theme.roundedCorners, "small")} onChange={(event) => updateTheme("roundedCorners", event.target.value)}><option value="none">None</option><option value="small">Small</option><option value="large">Large</option></select></label>
    <label className={styles.checkRow}><input type="checkbox" checked={theme.hasTransparentButton === true} onChange={(event) => updateTheme("hasTransparentButton", event.target.checked)} /> Use outlined buttons</label>
    <label className={styles.settingField}><span>Background image URL (HTTPS)</span><input type="url" placeholder="https://…" value={text(object(theme.background).href)} onChange={(event) => updateTheme("background", { ...object(theme.background), href: event.target.value })} /></label>
    <label className={styles.settingField}><span>Image layout</span><select value={text(object(theme.background).layout, "fullscreen")} onChange={(event) => updateTheme("background", { ...object(theme.background), layout: event.target.value })}><option value="fullscreen">Fullscreen</option><option value="repeat">Repeat</option><option value="no-repeat">No repeat</option></select></label>
    <label className={styles.settingField}><span>Image brightness</span><input type="range" min={-1} max={1} step={0.1} value={typeof object(theme.background).brightness === "number" ? object(theme.background).brightness as number : 0} onChange={(event) => updateTheme("background", { ...object(theme.background), brightness: Number(event.target.value) })} /></label>
    <label className={styles.checkRow}><input type="checkbox" checked={settings.showProgressBar !== false} onChange={(event) => updateTop("showProgressBar", event.target.checked)} /> Show progress indicator</label>
    <label className={styles.checkRow}><input type="checkbox" checked={settings.showNavArrows !== false} onChange={(event) => updateTop("showNavArrows", event.target.checked)} /> Show navigation arrows</label>
    <label className={styles.checkRow}><input type="checkbox" checked={settings.showLetters !== false} onChange={(event) => updateTop("showLetters", event.target.checked)} /> Show choice letters</label>
    <label className={styles.checkRow}><input type="checkbox" checked={welcome.enabled === true} onChange={(event) => updateNested("welcome", { enabled: event.target.checked })} /> Show welcome screen</label>
    {welcome.enabled === true && <><label className={styles.settingField}><span>Welcome title</span><input maxLength={200} value={text(welcome.title, "Welcome")} onChange={(event) => updateNested("welcome", { title: event.target.value })} /></label><label className={styles.settingField}><span>Welcome message</span><textarea rows={3} maxLength={1000} value={text(welcome.description)} onChange={(event) => updateNested("welcome", { description: event.target.value })} /></label></>}
    <p className={styles.settingsAutoSave}>Changes save automatically.</p>
  </div>;

  return <div className={styles.builderSettings}>
    <h2>Thank you screen</h2><p>Set the message shown after a successful submission.</p>
    <label className={styles.settingField}><span>Title</span><input maxLength={200} value={text(thankYou.title, "Thanks for your response!")} onChange={(event) => updateNested("thank_you", { title: event.target.value })} /></label>
    <label className={styles.settingField}><span>Message</span><textarea rows={4} maxLength={1000} value={text(thankYou.description)} onChange={(event) => updateNested("thank_you", { description: event.target.value })} /></label>
    <label className={styles.settingField}><span>Button label</span><input maxLength={50} value={text(thankYou.button, "Submit")} onChange={(event) => updateNested("thank_you", { button: event.target.value })} /></label>
    <p className={styles.settingsAutoSave}>Changes save automatically.</p>
  </div>;
}
