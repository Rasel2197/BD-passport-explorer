import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ClipboardPaste,
  Loader2,
  Maximize2,
  RotateCcw,
  ScanLine,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { UploadedImageState } from '../types/passport';
import { formatBytes } from '../utils/passport';

interface UploadPanelProps {
  image: UploadedImageState | null;
  isExtracting: boolean;
  error: string | null;
  onImageSelected: (file: File) => void;
  onExtract: () => void;
  onReset: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.5;

export function UploadPanel({
  image,
  isExtracting,
  error,
  onImageSelected,
  onExtract,
  onReset,
}: UploadPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isZoomOpen, setIsZoomOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; originX: number; originY: number } | null>(
    null,
  );

  // Reset zoom & pan whenever a new image is loaded or cleared
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsPanning(false);
  }, [image?.dataUrl]);

  const handleZoomIn = () => {
    setZoom((prev) => Math.min(MAX_ZOOM, Number((prev + ZOOM_STEP).toFixed(2))));
  };

  const handleZoomOut = () => {
    setZoom((prev) => {
      const next = Math.max(MIN_ZOOM, Number((prev - ZOOM_STEP).toFixed(2)));
      if (next <= 1) {
        setPan({ x: 0, y: 0 });
      }
      return next;
    });
  };

  const handleZoomReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPanning(true);
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      originX: pan.x,
      originY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !panStartRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPan({
      x: panStartRef.current.originX + dx,
      y: panStartRef.current.originY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsPanning(false);
    panStartRef.current = null;
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!image) return;
    e.preventDefault();
    if (e.deltaY < 0) {
      setZoom((prev) => Math.min(MAX_ZOOM, Number((prev + 0.25).toFixed(2))));
    } else {
      setZoom((prev) => {
        const next = Math.max(MIN_ZOOM, Number((prev - 0.25).toFixed(2)));
        if (next <= 1) setPan({ x: 0, y: 0 });
        return next;
      });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImageSelected(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onImageSelected(file);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  return (
    <section
      aria-label="Passport Upload"
      className="flex h-full flex-col rounded-xl border border-slate-800 bg-[#111827] p-5"
    >
      <div className="mb-4">
        <h2 className="text-base font-semibold tracking-tight text-slate-100">
          Passport Image
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">
          Upload, drop, or press Ctrl+V anywhere to paste
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Upload Passport Image"
        />
      </div>

      {/* Dropzone / Preview Container */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        className={`relative flex min-h-[290px] flex-1 flex-col items-center justify-center overflow-hidden rounded-lg border border-dashed transition-colors ${
          isDragging
            ? 'border-emerald-400 bg-emerald-500/10'
            : image
              ? 'border-slate-700/80 bg-[#090E1A]'
              : 'border-slate-700 bg-[#090E1A] hover:border-slate-600'
        }`}
      >
        {image ? (
          <>
            {/* Interactive Zoom & Pan Viewport */}
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheelZoom}
              onDoubleClick={() => {
                if (zoom > 1) {
                  handleZoomReset();
                } else {
                  setZoom(2);
                }
              }}
              className={`flex h-full w-full items-center justify-center overflow-hidden p-2 select-none ${
                zoom > 1
                  ? isPanning
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : 'cursor-zoom-in'
              }`}
              style={{ touchAction: zoom > 1 ? 'none' : 'auto' }}
            >
              <img
                src={image.dataUrl}
                alt="Uploaded Bangladeshi passport preview"
                referrerPolicy="no-referrer"
                draggable={false}
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transition: isPanning ? 'none' : 'transform 140ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                className="max-h-[380px] w-full object-contain will-change-transform"
              />
            </div>

            {/* Zoom Controls Bar */}
            <div
              className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1 rounded-lg border border-slate-700/90 bg-slate-900/95 p-1 backdrop-blur-sm"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoom <= MIN_ZOOM}
                title="Zoom Out"
                aria-label="Zoom out passport preview"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-200 transition-colors hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>

              <span className="min-w-[44px] text-center font-mono text-[11px] font-medium text-slate-300 tabular-nums">
                {Math.round(zoom * 100)}%
              </span>

              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoom >= MAX_ZOOM}
                title="Zoom In"
                aria-label="Zoom in passport preview"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-200 transition-colors hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={handleZoomReset}
                disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
                title="Reset Zoom"
                aria-label="Reset zoom"
                className="inline-flex h-7 items-center rounded-md px-2 text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-35 whitespace-nowrap"
              >
                Reset
              </button>

              <span className="mx-0.5 h-4 w-px bg-slate-700/80" aria-hidden="true" />

              <button
                type="button"
                onClick={() => setIsZoomOpen(true)}
                title="Inspect full size"
                aria-label="Open full size viewer"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-200 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 py-10 text-center focus-visible:outline-2 focus-visible:outline-emerald-500"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-emerald-400">
              <Upload className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-200">
                Drop passport photo here or click to browse
              </p>
              <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
                <ClipboardPaste className="h-3.5 w-3.5 text-slate-400" />
                <span>Supports JPG, PNG, WEBP and clipboard paste (Ctrl+V)</span>
              </p>
            </div>
          </button>
        )}
      </div>

      {/* Quiet metadata line */}
      {image && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-slate-400 tabular-nums">
          <div className="flex flex-wrap items-center gap-2">
            <span className="max-w-[200px] truncate text-slate-300" title={image.fileName}>
              {image.fileName}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {image.width}×{image.height}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatBytes(image.sizeBytes)}</span>
          </div>
          {zoom > 1 && (
            <span className="font-sans text-[11px] text-slate-400">
              Drag image to pan
            </span>
          )}
        </div>
      )}

      {/* Error message */}
      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span className="leading-relaxed">{error}</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onExtract}
          disabled={!image || isExtracting}
          className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 whitespace-nowrap"
        >
          {isExtracting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Extracting Details...
            </>
          ) : (
            <>
              <ScanLine className="h-4 w-4" />
              Extract Details
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onReset}
          disabled={isExtracting}
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:border-slate-600 hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400 whitespace-nowrap"
        >
          <RotateCcw className="h-4 w-4" />
          Clear / Reset
        </button>
      </div>

      {/* Full-size preview modal for inspecting blurry digits */}
      {isZoomOpen && image && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full size passport preview"
          onClick={() => setIsZoomOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <button
            type="button"
            onClick={() => setIsZoomOpen(false)}
            aria-label="Close full size preview"
            className="fixed right-5 top-5 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={image.dataUrl}
            alt="Full size passport preview"
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[94vw] rounded-lg border border-slate-800 object-contain"
          />
        </div>
      )}
    </section>
  );
}
