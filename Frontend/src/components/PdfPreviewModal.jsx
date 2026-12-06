// src/components/PdfPreviewModal.jsx

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Download,
  ExternalLink,
  FileText,
  FileWarning,
  Loader2,
  RotateCcw,
  RotateCw,
  X,
} from "lucide-react";
import {
  RotateDirection,
  SpecialZoomLevel,
  Viewer,
  Worker,
} from "@react-pdf-viewer/core";
import { defaultLayoutPlugin } from "@react-pdf-viewer/default-layout";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.js?url";

import "@react-pdf-viewer/core/lib/styles/index.css";
import "@react-pdf-viewer/default-layout/lib/styles/index.css";

import {
  fetchPdfBlobUrl,
  formatFileSize,
  getCachedPdfUrl,
  getStreamPdfUrl,
  isPdfFile,
  LARGE_PDF_THRESHOLD_BYTES,
} from "../lib/driveApi";

// Warm browser HTTP cache for the PDF.js worker as soon as the page mounts
if (typeof window !== "undefined") {
  fetch(workerUrl, { priority: "low" }).catch(() => {});
}

export default function PdfPreviewModal({ resource, onClose }) {
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains("dark")
  );
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );
  const [blobUrl, setBlobUrl] = useState(null);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [fetchError, setFetchError] = useState(null);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 640);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Sync viewer theme with the site's light/dark mode
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains("dark"));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  // Lock background scroll & support Escape key to close
  useEffect(() => {
    if (!resource) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [resource, onClose]);

  const renderToolbar = (Toolbar) => (
    <Toolbar>
      {(slots) => {
        const {
          CurrentPageInput,
          EnterFullScreen,
          GoToNextPage,
          GoToPreviousPage,
          NumberOfPages,
          Print,
          Rotate,
          ShowSearchPopover,
          Zoom,
          ZoomIn,
          ZoomOut,
        } = slots;

        return (
          <div className="rpv-custom-toolbar flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 w-full px-2 sm:px-3 py-1.5 bg-surface-2/80 border-b border-line text-ink">
            {/* Row 1 (Mobile) / Left (Desktop): Page Navigation + Mobile Quick Actions */}
            <div className="flex items-center justify-between sm:justify-start gap-1 w-full sm:w-auto">
              <div className="flex items-center gap-0.5 sm:gap-1">
                <ShowSearchPopover />
                <div className="h-4 w-px bg-line mx-0.5 hidden sm:block" />
                <GoToPreviousPage />
                <div className="flex items-center gap-1 text-xs font-medium px-0.5 sm:px-1">
                  <div className="w-10 sm:w-11">
                    <CurrentPageInput />
                  </div>
                  <span className="text-muted">/</span>
                  <NumberOfPages />
                </div>
                <GoToNextPage />
              </div>

              {/* Mobile-only Rotation + Fullscreen on Row 1 for fast thumb access */}
              <div className="flex sm:hidden items-center gap-0.5">
                <Rotate direction={RotateDirection.Backward}>
                  {(props) => (
                    <button
                      type="button"
                      onClick={props.onClick}
                      title="Rotate anticlockwise (90°)"
                      aria-label="Rotate anticlockwise"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-ink hover:bg-surface active:bg-surface transition-colors cursor-pointer"
                    >
                      <RotateCcw size={15} />
                    </button>
                  )}
                </Rotate>
                <Rotate direction={RotateDirection.Forward}>
                  {(props) => (
                    <button
                      type="button"
                      onClick={props.onClick}
                      title="Rotate clockwise (90°)"
                      aria-label="Rotate clockwise"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-ink hover:bg-surface active:bg-surface transition-colors cursor-pointer"
                    >
                      <RotateCw size={15} />
                    </button>
                  )}
                </Rotate>
                <EnterFullScreen />
              </div>
            </div>

            {/* Row 2 (Mobile) / Center (Desktop): Zoom Controls */}
            <div className="flex items-center justify-center sm:justify-start gap-1 w-full sm:w-auto pt-1 sm:pt-0 border-t sm:border-t-0 border-line/60">
              <ZoomOut />
              <Zoom />
              <ZoomIn />
            </div>

            {/* Desktop Right: Rotation, Print & Fullscreen */}
            <div className="hidden sm:flex items-center gap-1">
              <Rotate direction={RotateDirection.Backward}>
                {(props) => (
                  <button
                    type="button"
                    onClick={props.onClick}
                    title="Rotate anticlockwise (90°)"
                    aria-label="Rotate anticlockwise"
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-ink hover:bg-surface border border-transparent hover:border-line transition-colors cursor-pointer"
                  >
                    <RotateCcw size={15} />
                    <span className="hidden md:inline">Left</span>
                  </button>
                )}
              </Rotate>

              <Rotate direction={RotateDirection.Forward}>
                {(props) => (
                  <button
                    type="button"
                    onClick={props.onClick}
                    title="Rotate clockwise (90°)"
                    aria-label="Rotate clockwise"
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-ink hover:bg-surface border border-transparent hover:border-line transition-colors cursor-pointer"
                  >
                    <RotateCw size={15} />
                    <span className="hidden md:inline">Right</span>
                  </button>
                )}
              </Rotate>

              <div className="h-4 w-px bg-line mx-0.5" />
              <Print />
              <EnterFullScreen />
            </div>
          </div>
        );
      }}
    </Toolbar>
  );

  const isPdf = isPdfFile(resource);
  const useRangeStreaming =
    import.meta.env.PROD &&
    isPdf &&
    Boolean(resource?.id) &&
    Boolean(resource?.fileSize && resource.fileSize > LARGE_PDF_THRESHOLD_BYTES);

  // Fetch small/medium PDFs into memory-cached Blob URL; large PDFs stream via /api/pdf Range proxy
  useEffect(() => {
    if (!resource?.id || !isPdf) {
      setBlobUrl(null);
      setDownloadProgress(0);
      setFetchError(null);
      return undefined;
    }

    if (useRangeStreaming) {
      setBlobUrl(getStreamPdfUrl(resource.id));
      setDownloadProgress(100);
      setFetchError(null);
      return undefined;
    }

    const cached = getCachedPdfUrl(resource.id);
    if (cached) {
      setBlobUrl(cached);
      setDownloadProgress(100);
      setFetchError(null);
      return undefined;
    }

    let cancelled = false;
    setBlobUrl(null);
    setDownloadProgress(0);
    setFetchError(null);

    fetchPdfBlobUrl(resource.id, {
      expectedSize: resource.fileSize,
      onProgress: (pct) => {
        if (!cancelled) setDownloadProgress(pct);
      },
    })
      .then((url) => {
        if (!cancelled) {
          setBlobUrl(url);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFetchError(err?.message || "Unable to load PDF preview.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [resource?.id, resource?.fileSize, isPdf, useRangeStreaming]);

  const defaultLayoutPluginInstance = defaultLayoutPlugin({
    renderToolbar,
    sidebarTabs: (defaultTabs) => (isMobile ? [] : defaultTabs),
  });

  const canPreviewPdf = isPdf && Boolean(resource?.id);

  return (
    <AnimatePresence>
      {resource && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`PDF preview: ${resource.title}`}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full h-dvh sm:h-[92vh] sm:max-w-6xl sm:rounded-2xl border-0 sm:border border-line bg-surface text-ink shadow-hover flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-5 py-2.5 sm:py-3 border-b border-line bg-surface shrink-0">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <div className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                  <FileText size={17} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-ink truncate">
                    {resource.title}
                  </h3>
                  {(resource.subInfo || resource.meta || resource.fileSize) && (
                    <p className="text-[11px] sm:text-xs text-muted truncate">
                      {[resource.subInfo || resource.meta, formatFileSize(resource.fileSize)]
                        .filter(Boolean)
                        .join(" • ")}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Original Google Drive Viewer Option */}
                {resource.viewUrl && (
                  <a
                    href={resource.viewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open in original Google Drive viewer"
                    aria-label={`Open ${resource.title} in Google Drive`}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-xl text-xs font-semibold text-ink border border-line bg-surface-2/60 hover:bg-surface-2 active:scale-[0.98] transition-all duration-200"
                  >
                    <ExternalLink size={14} />
                    <span className="hidden sm:inline">Drive View</span>
                  </a>
                )}

                {/* Preserved Download Action */}
                <a
                  href={resource.downloadUrl || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Download file"
                  aria-label={`Download ${resource.title}`}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-semibold bg-primary text-surface hover:bg-primary-light active:scale-[0.98] transition-all duration-200 shadow-xs"
                >
                  <Download size={14} />
                  <span className="hidden sm:inline">Download</span>
                </a>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close preview"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-line bg-surface-2/60 text-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            {/* Main PDF Viewer Body */}
            <div className="flex-1 min-h-0 bg-background relative overflow-hidden">
              {canPreviewPdf ? (
                fetchError ? (
                  <div className="flex flex-col items-center justify-center h-full p-6 text-center max-w-md mx-auto">
                    <div className="w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-500 flex items-center justify-center mb-4">
                      <AlertCircle size={24} />
                    </div>
                    <h4 className="text-base font-bold text-ink">
                      Unable to load PDF preview
                    </h4>
                    <p className="mt-1.5 text-xs text-muted leading-relaxed">
                      {fetchError}
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      {resource.viewUrl && (
                        <a
                          href={resource.viewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border border-line bg-surface-2/60 text-ink hover:bg-surface-2 transition-colors"
                        >
                          <ExternalLink size={14} />
                          Open in Google Drive
                        </a>
                      )}
                      {resource.downloadUrl && (
                        <a
                          href={resource.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-primary text-surface hover:bg-primary-light transition-colors"
                        >
                          <Download size={14} />
                          Download File Instead
                        </a>
                      )}
                    </div>
                  </div>
                ) : !blobUrl ? (
                  <div className="flex flex-col items-center justify-center h-full gap-3 p-6 text-center">
                    <Loader2 size={32} className="animate-spin text-primary" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-ink">
                        Loading PDF...
                      </p>
                      <p className="text-xs text-muted">
                        {downloadProgress > 0
                          ? `${downloadProgress}% downloaded`
                          : "Connecting to Google Drive..."}
                      </p>
                    </div>
                  </div>
                ) : (
                  <Worker workerUrl={workerUrl}>
                    <div className="h-full w-full rpv-adhyaay-theme">
                      <Viewer
                        key={blobUrl}
                        fileUrl={blobUrl}
                        defaultScale={isMobile ? SpecialZoomLevel.PageWidth : undefined}
                        theme={isDark ? "dark" : "light"}
                        plugins={[defaultLayoutPluginInstance]}
                        renderLoader={(percentages) => (
                          <div className="flex flex-col items-center justify-center h-full gap-3 p-6 text-center">
                            <Loader2
                              size={32}
                              className="animate-spin text-primary"
                            />
                            <div className="space-y-1">
                              <p className="text-sm font-semibold text-ink">
                                Rendering PDF...
                              </p>
                              <p className="text-xs text-muted">
                                {Math.round(percentages)}%
                              </p>
                            </div>
                          </div>
                        )}
                        renderError={(error) => (
                          <div className="flex flex-col items-center justify-center h-full p-6 text-center max-w-md mx-auto">
                            <div className="w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-500 flex items-center justify-center mb-4">
                              <AlertCircle size={24} />
                            </div>
                            <h4 className="text-base font-bold text-ink">
                              Unable to render PDF preview
                            </h4>
                            <p className="mt-1.5 text-xs text-muted leading-relaxed">
                              {error?.message ||
                                "The file may be corrupted or unsupported."}
                            </p>
                            {resource.downloadUrl && (
                              <a
                                href={resource.downloadUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-primary text-surface hover:bg-primary-light transition-colors"
                              >
                                <Download size={14} />
                                Download File Instead
                              </a>
                            )}
                          </div>
                        )}
                      />
                    </div>
                  </Worker>
                )
              ) : (
                <div className="flex flex-col items-center justify-center h-full p-6 text-center max-w-md mx-auto">
                  <div className="w-14 h-14 rounded-2xl bg-secondary/10 border border-secondary/20 text-secondary flex items-center justify-center mb-4">
                    <FileWarning size={24} />
                  </div>
                  <h4 className="text-base font-bold text-ink">
                    In-app preview is only available for PDF files
                  </h4>
                  <p className="mt-1.5 text-xs text-muted leading-relaxed">
                    This resource ({resource.title}) is not a PDF document or
                    cannot be rendered directly in the PDF viewer.
                  </p>
                  {resource.downloadUrl && (
                    <a
                      href={resource.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-primary text-surface hover:bg-primary-light transition-colors"
                    >
                      <Download size={14} />
                      Download File
                    </a>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
