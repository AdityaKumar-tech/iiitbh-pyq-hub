export async function fetchPYQsFromDrive(folderId) {
  if (!folderId || folderId.startsWith("placeholder")) {
    return [];
  }

  const apiKey = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY;
  if (!apiKey) {
    console.error("Missing Google Drive API Key");
    return { error: "Missing Google Drive API Key in .env file" };
  }

  try {
    const query = `'${folderId}' in parents and trashed = false`;
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&key=${apiKey}&fields=files(id,name,mimeType,size,webViewLink,webContentLink,modifiedTime)&supportsAllDrives=true&includeItemsFromAllDrives=true`;

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Drive API responded with ${response.status}`);
    }

    const data = await response.json();
    return (data.files || []).map(file => ({
      id: file.id,
      title: file.name,
      meta: `Updated ${new Date(file.modifiedTime).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
      type: "pyqs",
      mimeType: file.mimeType,
      fileSize: file.size ? Number(file.size) : null,
      viewUrl: file.webViewLink,
      downloadUrl: file.webContentLink
    }));
  } catch (error) {
    console.error("Error fetching PYQs from Google Drive:", error);
    return { error: error.message };
  }
}

export async function fetchRecentResourcesFromDrive(pyqData) {
  const apiKey = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY;
  if (!apiKey || !pyqData || !pyqData.semesters) {
    return [];
  }

  try {
    const targets = [];
    for (const sem of pyqData.semesters) {
      for (const sub of sem.subjects) {
        if (sub.pyqs_folder_id) {
          targets.push({
            folderId: sub.pyqs_folder_id,
            semNumber: sem.semester_number,
            subjectName: sub.name,
            subjectSlug: sub.slug,
            type: "PYQ",
            color: "from-emerald-500 to-teal-500",
          });
        }
        if (sub.notes_folder_id && sub.notes_folder_id !== sub.pyqs_folder_id) {
          targets.push({
            folderId: sub.notes_folder_id,
            semNumber: sem.semester_number,
            subjectName: sub.name,
            subjectSlug: sub.slug,
            type: "Notes",
            color: "from-indigo-500 to-violet-500",
          });
        }
      }
    }

    // Deduplicate target folder IDs to avoid duplicate queries
    const uniqueFolderMap = new Map();
    for (const t of targets) {
      if (!uniqueFolderMap.has(t.folderId)) {
        uniqueFolderMap.set(t.folderId, t);
      }
    }
    const uniqueTargets = Array.from(uniqueFolderMap.values());
    if (uniqueTargets.length === 0) return [];

    // Chunk requests into batches of 40 for optimal performance
    const CHUNK_SIZE = 40;
    const allFiles = [];

    for (let i = 0; i < uniqueTargets.length; i += CHUNK_SIZE) {
      const chunk = uniqueTargets.slice(i, i + CHUNK_SIZE);
      const chunkPromises = chunk.map(async (target) => {
        const query = `'${target.folderId}' in parents and trashed = false`;
        const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&key=${apiKey}&fields=files(id,name,mimeType,size,webViewLink,webContentLink,modifiedTime)&supportsAllDrives=true&includeItemsFromAllDrives=true`;

        try {
          const response = await fetch(url);
          if (!response.ok) return [];
          const data = await response.json();
          const files = data.files || [];

          return files.map((file) => ({
            id: file.id,
            title: file.name,
            type: target.type,
            semester: `Semester ${target.semNumber}`,
            semNumber: target.semNumber,
            subject: target.subjectName,
            subjectSlug: target.subjectSlug,
            subInfo: `Sem ${target.semNumber} • ${target.subjectName}`,
            modifiedTime: file.modifiedTime,
            mimeType: file.mimeType,
            fileSize: file.size ? Number(file.size) : null,
            color: target.type === "PYQ" ? "from-emerald-500 to-teal-500" : "from-indigo-500 to-violet-500",
            viewUrl: file.webViewLink,
            downloadUrl: file.webContentLink,
          }));
        } catch {
          return [];
        }
      });

      const chunkResults = await Promise.all(chunkPromises);
      allFiles.push(...chunkResults.flat());
    }

    // Sort by modifiedTime descending (newest first)
    allFiles.sort((a, b) => new Date(b.modifiedTime) - new Date(a.modifiedTime));

    // Return the top 4 most recently uploaded/modified files
    return allFiles.slice(0, 4);
  } catch (error) {
    console.error("Error fetching recent resources:", error);
    return [];
  }
}

export function getDrivePdfUrl(fileId) {
  const apiKey = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY;
  if (!fileId || !apiKey) return null;
  return `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&key=${encodeURIComponent(apiKey)}&supportsAllDrives=true`;
}

const MAX_CACHED_PDFS = 12;
const pdfBlobCache = new Map();
const inFlightPdfRequests = new Map();
const pdfProgressListeners = new Map();

function notifyProgress(fileId, pct) {
  const listeners = pdfProgressListeners.get(fileId);
  if (!listeners) return;
  for (const cb of listeners) {
    cb(pct);
  }
}

function setCachedPdfUrl(fileId, blobUrl) {
  if (pdfBlobCache.has(fileId)) {
    pdfBlobCache.delete(fileId);
  } else if (pdfBlobCache.size >= MAX_CACHED_PDFS) {
    const oldestKey = pdfBlobCache.keys().next().value;
    const oldestUrl = pdfBlobCache.get(oldestKey);
    pdfBlobCache.delete(oldestKey);
    if (oldestUrl) URL.revokeObjectURL(oldestUrl);
  }
  pdfBlobCache.set(fileId, blobUrl);
}

export function getCachedPdfUrl(fileId) {
  if (!fileId || !pdfBlobCache.has(fileId)) return null;
  const url = pdfBlobCache.get(fileId);
  // Refresh LRU position
  pdfBlobCache.delete(fileId);
  pdfBlobCache.set(fileId, url);
  return url;
}

export function isPdfFile(resource) {
  if (!resource) return false;
  if (resource.mimeType === "application/pdf") return true;
  return Boolean(resource.title?.toLowerCase().endsWith(".pdf"));
}

export async function fetchPdfBlobUrl(fileId, { expectedSize = null, onProgress } = {}) {
  const cached = getCachedPdfUrl(fileId);
  if (cached) {
    onProgress?.(100);
    return cached;
  }

  const url = getDrivePdfUrl(fileId);
  if (!url) {
    throw new Error("Missing Google Drive file ID or API key.");
  }

  if (onProgress) {
    let listeners = pdfProgressListeners.get(fileId);
    if (!listeners) {
      listeners = new Set();
      pdfProgressListeners.set(fileId, listeners);
    }
    listeners.add(onProgress);
  }

  let requestPromise = inFlightPdfRequests.get(fileId);
  if (!requestPromise) {
    requestPromise = (async () => {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Unable to fetch PDF (HTTP ${response.status}).`);
      }

      const contentLength = Number(response.headers.get("content-length")) || expectedSize || 0;
      if (!response.body) {
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        setCachedPdfUrl(fileId, blobUrl);
        return blobUrl;
      }

      const reader = response.body.getReader();
      const chunks = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        if (contentLength > 0) {
          notifyProgress(fileId, Math.min(99, Math.round((received / contentLength) * 100)));
        }
      }

      const blob = new Blob(chunks, { type: "application/pdf" });
      const blobUrl = URL.createObjectURL(blob);
      setCachedPdfUrl(fileId, blobUrl);
      return blobUrl;
    })().finally(() => {
      inFlightPdfRequests.delete(fileId);
      pdfProgressListeners.delete(fileId);
    });

    inFlightPdfRequests.set(fileId, requestPromise);
  }

  try {
    const blobUrl = await requestPromise;
    onProgress?.(100);
    return blobUrl;
  } finally {
    if (onProgress) {
      pdfProgressListeners.get(fileId)?.delete(onProgress);
    }
  }
}

export function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
}

export const LARGE_PDF_THRESHOLD_BYTES = 4 * 1024 * 1024; // 4 MB

export function getStreamPdfUrl(fileId) {
  if (!fileId) return null;
  return `/api/pdf?id=${encodeURIComponent(fileId)}`;
}

export function prefetchPdf(resource) {
  if (!resource?.id || !isPdfFile(resource)) return;
  // Skip full-file prefetch for large PDFs in production since they stream via /api/pdf
  if (import.meta.env.PROD && resource.fileSize && resource.fileSize > LARGE_PDF_THRESHOLD_BYTES) {
    return;
  }
  if (getCachedPdfUrl(resource.id) || inFlightPdfRequests.has(resource.id)) return;
  fetchPdfBlobUrl(resource.id, { expectedSize: resource.fileSize }).catch(() => {});
}
