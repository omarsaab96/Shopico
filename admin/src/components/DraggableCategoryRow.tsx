import { useSortable } from "@dnd-kit/sortable";
import type { ReactNode } from "react";

export default function DraggableCategoryRow({ id, disabled, label, children }: {
  id: string; disabled: boolean; label: string; children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id, disabled, transition: { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  });
  return <tr ref={setNodeRef} className={`productRow category-sortable-row${isDragging ? " category-drop-gap" : ""}`}
    style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition }}>
    <td><button ref={setActivatorNodeRef} type="button" className="ghost-btn category-drag-handle" disabled={disabled} aria-label={label}
      title={label} {...attributes} {...listeners}>&#8942;&#8942;</button></td>
    {children}
  </tr>;
}
