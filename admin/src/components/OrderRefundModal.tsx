import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ModalContent } from "./ModalSurface";
import { useI18n } from "../context/I18nContext";

export default function OrderRefundModal({ title, busy, onClose, children }: {
  title: string; busy: boolean; onClose: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return createPortal(<dialog ref={dialog} className="order-refund-dialog" aria-labelledby="order-refund-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => {
      if (busy || event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
    }}>
    <ModalContent>
      <div className="modal-header"><h3 id="order-refund-title">{title}</h3><button autoFocus type="button" className="ghost-btn" aria-label={t("close")} disabled={busy} onClick={onClose}>×</button></div>
      {children}
    </ModalContent>
  </dialog>, document.body);
}
