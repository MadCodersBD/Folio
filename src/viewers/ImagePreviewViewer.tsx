import type { ImagePreviewDocument } from "../types/document";
import type { ViewerProps } from "./registry";

export function ImagePreviewViewer({
  document: img,
  zoom,
}: ViewerProps<ImagePreviewDocument>) {
  return (
    <div className="h-full w-full overflow-auto flex items-center justify-center p-8 bg-zinc-100 dark:bg-zinc-950">
      <img
        src={img.data_uri}
        alt="Attachment preview"
        style={{ transform: `scale(${zoom / 100})` }}
        className="max-w-full max-h-full rounded-lg shadow-lg border border-zinc-200 dark:border-zinc-800 transition-transform"
      />
    </div>
  );
}
