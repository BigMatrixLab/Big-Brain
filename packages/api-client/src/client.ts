import { bindHttp, type HttpOptions } from "./http";
import { httpFilesApi, type FilesApi } from "./files";
import { mockFilesApi } from "./mock/blobs";
import { httpAuthApi, mockAuthApi, type AuthApi } from "./modules/auth";
import { httpPeopleApi, mockPeopleApi, type PeopleApi } from "./modules/people";
import { httpProjectsApi, mockProjectsApi, type ProjectsApi } from "./modules/projects";
import { httpChatApi, mockChatApi, type ChatApi } from "./modules/chat";
import { httpMeetingsApi, mockMeetingsApi, type MeetingsApi } from "./modules/meetings";
import { httpLogBookApi, mockLogBookApi, type LogBookApi } from "./modules/logbook";
import { httpFinanceApi, mockFinanceApi, type FinanceApi } from "./modules/finance";
import { httpPayrollApi, mockPayrollApi, type PayrollApi } from "./modules/payroll";
import { httpDocumentsApi, mockDocumentsApi, type DocumentsApi } from "./modules/documents";
import { httpNotificationsApi, mockNotificationsApi, type NotificationsApi } from "./modules/notifications";
import { httpDashboardApi, mockDashboardApi, type DashboardApi } from "./modules/dashboard";
import { httpAuditApi, mockAuditApi, type AuditApi } from "./modules/audit";
import { httpCalendarApi, mockCalendarApi, type CalendarApi } from "./modules/calendar";
import { httpVoiceApi, mockVoiceApi, type VoiceApi } from "./modules/voice";

export type ApiClientOptions = { mode: "mock" } | ({ mode: "http" } & HttpOptions);

/** One namespace per module. Each lives in ./modules/<module>.ts. */
export interface ApiClient {
  readonly mode: ApiClientOptions["mode"];
  auth: AuthApi;
  people: PeopleApi;
  projects: ProjectsApi;
  chat: ChatApi;
  meetings: MeetingsApi;
  logBook: LogBookApi;
  finance: FinanceApi;
  /** Finance payroll and people's salaries. */
  payroll: PayrollApi;
  documents: DocumentsApi;
  notifications: NotificationsApi;
  dashboard: DashboardApi;
  audit: AuditApi;
  /** Settings > Calendar: the calendar link and Google Calendar sync. */
  calendar: CalendarApi;
  /** Voice rooms, DM calls and their sockets. */
  voice: VoiceApi;
  /** Download links for stored files (card attachments, chat files, receipts). */
  files: FilesApi;
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  if (options.mode === "mock") {
    return {
      mode: "mock",
      auth: mockAuthApi(),
      people: mockPeopleApi(),
      projects: mockProjectsApi(),
      chat: mockChatApi(),
      meetings: mockMeetingsApi(),
      logBook: mockLogBookApi(),
      finance: mockFinanceApi(),
      payroll: mockPayrollApi(),
      documents: mockDocumentsApi(),
      notifications: mockNotificationsApi(),
      dashboard: mockDashboardApi(),
      audit: mockAuditApi(),
      calendar: mockCalendarApi(),
      voice: mockVoiceApi(),
      files: mockFilesApi(),
    };
  }
  const http = bindHttp(options);
  return {
    mode: "http",
    auth: httpAuthApi(http),
    people: httpPeopleApi(http),
    projects: httpProjectsApi(http),
    chat: httpChatApi(http),
    meetings: httpMeetingsApi(http),
    logBook: httpLogBookApi(http),
    finance: httpFinanceApi(http),
    payroll: httpPayrollApi(http),
    documents: httpDocumentsApi(http),
    notifications: httpNotificationsApi(http),
    dashboard: httpDashboardApi(http),
    audit: httpAuditApi(http),
    calendar: httpCalendarApi(http),
    voice: httpVoiceApi(http),
    files: httpFilesApi(http),
  };
}
