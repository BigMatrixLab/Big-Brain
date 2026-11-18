import type { DocumentTypeId } from "@big-brain/types";
import {
  employmentCertificate,
  experienceCertificate,
  internshipCertificate,
  noObjectionLetter,
  salaryCertificate,
} from "./certificates";
import { appointmentLetter, offerLetter, releaseLetter } from "./letters";
import { payslip } from "./payslip";
import type { DocumentLayout } from "./types";

export type { DocumentLayout, LayoutProps } from "./types";
export { payslipTotals } from "./payslip";

/** The body of each document type. Both entities share them; the letterhead differs. */
export const DOCUMENT_LAYOUTS: Record<DocumentTypeId, DocumentLayout> = {
  "offer-letter": offerLetter,
  "appointment-letter": appointmentLetter,
  "experience-certificate": experienceCertificate,
  "salary-certificate": salaryCertificate,
  "employment-certificate": employmentCertificate,
  "internship-certificate": internshipCertificate,
  noc: noObjectionLetter,
  "release-letter": releaseLetter,
  payslip,
};
