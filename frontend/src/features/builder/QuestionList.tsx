"use client";

import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Question, QuestionKind } from "@/lib/api/types";
import { questionKinds, questionTypeRegistry } from "@/question-types/registry";
import { MockFeature } from "@/features/shared/MockFeature";
import styles from "./Builder.module.css";

function SortableQuestion({ question, selected, onSelect }: { question: Question; selected: boolean; onSelect: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: question.id });
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`${styles.questionItem} ${selected ? styles.questionSelected : ""} ${isDragging ? styles.dragging : ""}`}>
    <button ref={setActivatorNodeRef} type="button" className={styles.dragHandle} aria-label={`Reorder ${question.title}`} {...attributes} {...listeners}>⠿</button>
    <button type="button" className={styles.questionSelect} onClick={onSelect}>
      <span className={styles.questionKind}>{questionTypeRegistry[question.type].label}</span>
      <span className={styles.questionName}>{question.title || "Untitled question"}</span>
    </button>
    <span className={styles.requiredDot} aria-label={question.required ? "Required" : "Optional"}>{question.required ? "*" : ""}</span>
  </div>;
}

export function QuestionList({ questions, selectedId, onSelect, onReorder, onAdd, welcomeEnabled, onAddWelcome, onEditEnding, mobileOpen = false, onClose }: {
  questions: Question[]; selectedId: number | null; onSelect: (id: number) => void;
  onReorder: (ids: number[]) => void; onAdd: (kind: QuestionKind) => void;
  welcomeEnabled: boolean; onAddWelcome: () => void; onEditEnding: () => void;
  mobileOpen?: boolean; onClose?: () => void;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  function dragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = questions.map((question) => question.id);
    const from = ids.indexOf(Number(active.id));
    const to = ids.indexOf(Number(over.id));
    if (from < 0 || to < 0) return;
    const [id] = ids.splice(from, 1);
    ids.splice(to, 0, id!);
    onReorder(ids);
  }

  return <aside className={`${styles.leftPane} ${mobileOpen ? styles.mobilePaneOpen : ""}`} aria-label="Questions" role={mobileOpen ? "dialog" : undefined} aria-modal={mobileOpen ? true : undefined}>
    <div className={styles.mobileDrawerHeader}><strong>Questions</strong><button type="button" aria-label="Close questions" onClick={onClose}>×</button></div>
    <button className={styles.modePicker} type="button" disabled title="Universal mode is a mock feature"><MockFeature>Universal mode</MockFeature><span aria-hidden="true">⌄</span></button>
    <div className={styles.paneHeading}><span>Pages</span></div>
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
      <SortableContext items={questions.map((question) => question.id)} strategy={verticalListSortingStrategy}>
        <div className={styles.questionList}>
          {questions.map((question) => <SortableQuestion key={question.id} question={question} selected={selectedId === question.id} onSelect={() => onSelect(question.id)} />)}
        </div>
      </SortableContext>
    </DndContext>
    <button className={styles.welcomeButton} type="button" onClick={onAddWelcome}><span aria-hidden="true">☼</span>{welcomeEnabled ? "Welcome screen" : "Add Welcome Screen"}<span aria-hidden="true">＋</span></button>
    <div className={styles.endingsPanel}><div className={styles.endingsHeading}>Endings<button type="button" aria-label="Add another ending (mock)" title="Multiple endings are a mock feature" disabled><MockFeature>＋</MockFeature></button></div><button type="button" className={styles.endingItem} onClick={onEditEnding}>Thank you screen</button></div>
    <details className={styles.addMenu}>
      <summary><span aria-hidden="true">＋</span> Add question</summary>
      <div className={styles.typeMenu} role="menu" aria-label="Question type">
        {questionKinds.map((kind) => <button key={kind} role="menuitem" type="button" onClick={() => onAdd(kind)}>{questionTypeRegistry[kind].label}</button>)}
      </div>
    </details>
  </aside>;
}
