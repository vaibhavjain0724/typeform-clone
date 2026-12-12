"use client";

import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Question, QuestionKind } from "@/lib/api/types";
import { questionKinds, questionTypeRegistry } from "@/question-types/registry";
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

export function QuestionList({ questions, selectedId, onSelect, onReorder, onAdd }: {
  questions: Question[]; selectedId: number | null; onSelect: (id: number) => void;
  onReorder: (ids: number[]) => void; onAdd: (kind: QuestionKind) => void;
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

  return <aside className={styles.leftPane} aria-label="Questions">
    <div className={styles.paneHeading}><span>Content</span><span>{questions.length}</span></div>
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
      <SortableContext items={questions.map((question) => question.id)} strategy={verticalListSortingStrategy}>
        <div className={styles.questionList}>
          {questions.map((question) => <SortableQuestion key={question.id} question={question} selected={selectedId === question.id} onSelect={() => onSelect(question.id)} />)}
        </div>
      </SortableContext>
    </DndContext>
    <details className={styles.addMenu}>
      <summary><span aria-hidden="true">＋</span> Add question</summary>
      <div className={styles.typeMenu} role="menu" aria-label="Question type">
        {questionKinds.map((kind) => <button key={kind} role="menuitem" type="button" onClick={() => onAdd(kind)}>{questionTypeRegistry[kind].label}</button>)}
      </div>
    </details>
  </aside>;
}
