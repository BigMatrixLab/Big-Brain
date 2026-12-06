import type { DocumentTypeId } from "@big-brain/types";
import { certificateOfParticipation, employmentCertificate, experienceCertificate, internshipCertificate, salaryCertificate } from "./certificates";
import { advanceSettlement, cashAdvanceRequisition, invoice, moneyReceipt, paymentVoucher, purchaseOrder, purchaseRequisition, quotation, workOrder } from "./finance";
import {
  appointmentLetter,
  noObjectionLetter,
  offerLetter,
  officeOrder,
  probationConfirmationLetter,
  promotionLetter,
  recommendationLetter,
  releaseLetter,
  salaryIncrementLetter,
  terminationLetter,
  warningLetter,
} from "./letters";
import { payslip } from "./payslip";
import type { DocumentLayout } from "./types";

export type { DocumentKind, DocumentLayout } from "./types";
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
  "probation-confirmation-letter": probationConfirmationLetter,
  "promotion-letter": promotionLetter,
  "salary-increment-letter": salaryIncrementLetter,
  "warning-letter": warningLetter,
  "termination-letter": terminationLetter,
  "recommendation-letter": recommendationLetter,
  "office-order": officeOrder,
  "payment-voucher": paymentVoucher,
  "money-receipt": moneyReceipt,
  "purchase-requisition": purchaseRequisition,
  "cash-advance-requisition": cashAdvanceRequisition,
  "advance-settlement": advanceSettlement,
  "work-order": workOrder,
  "purchase-order": purchaseOrder,
  quotation,
  invoice,
  "certificate-of-participation": certificateOfParticipation,
};
