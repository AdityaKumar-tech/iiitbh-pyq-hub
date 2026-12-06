export const config = {
  runtime: "edge",
};

export default async function handler(request) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "Range, Content-Type",
      },
    });
  }

  const { searchParams } = new URL(request.url);
  const fileId = searchParams.get("id");

  if (!fileId || !/^[a-zA-Z0-9_-]{10,}$/.test(fileId)) {
    return new Response(JSON.stringify({ error: "Invalid file ID" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const apiKey =
    process.env.GOOGLE_DRIVE_API_KEY || process.env.VITE_GOOGLE_DRIVE_API_KEY;

  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: "Server missing Google Drive API key" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    fileId
  )}?alt=media&key=${encodeURIComponent(apiKey)}&supportsAllDrives=true`;

  const forwardHeaders = new Headers();
  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    forwardHeaders.set("Range", rangeHeader);
  }

  const driveResponse = await fetch(driveUrl, {
    method: request.method === "HEAD" ? "HEAD" : "GET",
    headers: forwardHeaders,
  });

  if (!driveResponse.ok && driveResponse.status !== 206) {
    return new Response(
      JSON.stringify({ error: `Drive error (${driveResponse.status})` }),
      {
        status: driveResponse.status,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const responseHeaders = new Headers({
    "Content-Type": driveResponse.headers.get("content-type") || "application/pdf",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers": "Accept-Ranges, Content-Range, Content-Length",
  });

  const contentLength = driveResponse.headers.get("content-length");
  if (contentLength) {
    responseHeaders.set("Content-Length", contentLength);
  }

  const contentRange = driveResponse.headers.get("content-range");
  if (contentRange) {
    responseHeaders.set("Content-Range", contentRange);
  }

  return new Response(driveResponse.body, {
    status: driveResponse.status,
    headers: responseHeaders,
  });
}
