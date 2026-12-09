import React from "react";
import { X } from "lucide-react";

interface ImagePreviewModalProps {
  url: string | null;
  title: string;
  onClose: () => void;
}

export const ImagePreviewModal: React.FC<ImagePreviewModalProps> = ({
  url,
  title,
  onClose,
}) => {
  if (!url) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E4E7F0] px-4 py-3">
          <h3 className="font-kpi text-sm font-bold text-[#111528]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#5A6178] hover:bg-[#F5F7FC] hover:text-[#111528]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="bg-[#0B1640] p-2">
          <img
            src={url}
            alt={title}
            className="mx-auto max-h-[420px] w-auto rounded-xl object-contain"
          />
        </div>
      </div>
    </div>
  );
};
