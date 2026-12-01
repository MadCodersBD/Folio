import type { ComponentType } from "react";
import type { ParsedDocument } from "../types/document";
import { MarkdownViewer } from "./MarkdownViewer";
import { EmailViewer } from "./EmailViewer";
import { ImagePreviewViewer } from "./ImagePreviewViewer";

export interface ViewerProps<T extends ParsedDocument = ParsedDocument> {
  document: T;
  filePath: string | null;
  zoom: number;
  searchQuery: string;
  onPreviewAttachment: (attachmentId: string) => void;
}

export interface ViewerRegistration {
  kind: ParsedDocument["kind"];
  label: string;
  badgeText: (doc: ParsedDocument) => string;
  badgeClass: string;
  component: ComponentType<ViewerProps<any>>;
}

/**
 * Frontend Viewer Registry.
 * Phase 2 will register `mailbox`, `structured_data`, and `plain_text` here.
 */
export const VIEWER_REGISTRY: Record<ParsedDocument["kind"], ViewerRegistration> = {
  markdown: {
    kind: "markdown",
    label: "Markdown",
    badgeText: () => "MD",
    badgeClass:
      "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/60",
    component: MarkdownViewer,
  },
  email: {
    kind: "email",
    label: "Email",
    badgeText: (doc) =>
      doc.kind === "email" ? doc.source_format.toUpperCase() : "MAIL",
    badgeClass:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60",
    component: EmailViewer,
  },
  image_preview: {
    kind: "image_preview",
    label: "Image",
    badgeText: () => "IMG",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60",
    component: ImagePreviewViewer,
  },
};

export function getViewerForDocument(doc: ParsedDocument): ViewerRegistration {
  return VIEWER_REGISTRY[doc.kind];
}
