"use client";

import { useViewer } from "@/shared/session/viewer";
import DocumentHubPage from "./document-hub-page";
import MyDocumentsPage from "./my-documents-page";

/**
 * /documents/: the Document Hub for Admins and Superadmins (every letter, file and organisation
 * document, their own included), and My documents for everyone else.
 */
export default function DocumentsPage() {
  const { can } = useViewer();
  return can("admin") ? <DocumentHubPage /> : <MyDocumentsPage />;
}
