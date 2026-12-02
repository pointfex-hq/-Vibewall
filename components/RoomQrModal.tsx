"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { Icon } from "@/components/icons";

interface RoomQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomCode: string;
  roomTitle?: string;
}

/**
 * @purpose Displays a scannable QR invitation badge, clickable entry link, copy
 * control, and PNG download for any room across Landing, Wall, and Host views.
 */
export default function RoomQrModal({
  isOpen,
  onClose,
  roomCode,
  roomTitle,
}: RoomQrModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const normalizedCode = roomCode.trim().toUpperCase();
  const joinUrl = origin
    ? `${origin}/r/${encodeURIComponent(normalizedCode)}`
    : `/r/${encodeURIComponent(normalizedCode)}`;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !normalizedCode) return;
    let active = true;
    QRCode.toDataURL(joinUrl, {
      width: 320,
      margin: 2,
      color: { dark: "#1E1216", light: "#FFFFFF" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, normalizedCode, joinUrl]);

  const handleBackdropFallback = (e: React.MouseEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog || e.target !== dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;
    const rect = dialog.getBoundingClientRect();
    const inside =
      rect.top <= e.clientY &&
      e.clientY <= rect.top + rect.height &&
      rect.left <= e.clientX &&
      e.clientX <= rect.left + rect.width;
    if (!inside) onClose();
  };

  const handleCopy = async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    await navigator.clipboard.writeText(joinUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as any)}
      onClose={onClose}
      onClick={handleBackdropFallback}
      aria-labelledby="room-qr-modal-title"
      className="m-auto w-[min(92vw,420px)] rounded-3xl border border-outline/60 bg-surface-container p-6 text-on-surface shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-start justify-between gap-3 border-b border-outline/40 pb-3">
        <div>
          <span className="figma-kicker">Instant Room QR</span>
          <h3 id="room-qr-modal-title" className="mt-0.5 font-heading text-lg font-extrabold text-on-surface">
            {roomTitle || "Join Live Wall"}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close QR modal"
          className="flex h-8 w-8 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
        >
          <Icon name="close" size={18} />
        </button>
      </div>

      <div className="mt-5 flex flex-col items-center gap-4 text-center">
        <Link
          href={`/r/${encodeURIComponent(normalizedCode)}`}
          onClick={onClose}
          className="group flex flex-col items-center gap-2 rounded-2xl bg-white p-4 shadow-xl transition-transform hover:scale-[1.02]"
          title={`Open /r/${normalizedCode}`}
        >
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`QR code for room ${normalizedCode}`} className="h-52 w-52" />
          ) : (
            <div className="flex h-52 w-52 items-center justify-center text-sm text-[#6E5957]">
              Generating QR...
            </div>
          )}
          <span className="text-xs font-bold text-[#A61C3C] group-hover:underline">
            Tap QR to open Room #{normalizedCode}
          </span>
        </Link>

        <div className="w-full rounded-xl border border-outline/40 bg-surface-container-low px-3 py-2 text-xs text-on-surface-variant break-all">
          {joinUrl}
        </div>

        <div className="flex w-full gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="figma-card flex flex-1 items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-bold text-on-surface hover:border-primary/60"
          >
            <Icon name={copied ? "check" : "content_copy"} size={15} />
            <span>{copied ? "Copied!" : "Copy Link"}</span>
          </button>
          {qrDataUrl && (
            <a
              href={qrDataUrl}
              download={`vibewall-${normalizedCode}-qr.png`}
              className="figma-primary-btn flex-1 py-2.5 px-3 text-xs"
            >
              <Icon name="download" size={15} />
              <span>Save QR</span>
            </a>
          )}
        </div>
      </div>
    </dialog>
  );
}
