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
import { httpFundTrackerApi, mockFundTrackerApi, type FundTrackerApi } from "./modules/fund-tracker";
import { httpLeaveApi, mockLeaveApi, type LeaveApi } from "./modules/leave";
import { httpDocumentsApi, mockDocumentsApi, type DocumentsApi } from "./modules/documents";
import { httpLibraryApi, mockLibraryApi, type LibraryApi } from "./modules/library";
import { httpStorageApi, mockStorageApi, type StorageApi } from "./modules/storage";
import { httpActivityEmailApi, mockActivityEmailApi, type ActivityEmailApi } from "./modules/activity-email";
import { httpNotificationsApi, mockNotificationsApi, type NotificationsApi } from "./modules/notifications";
import { httpDashboardApi, mockDashboardApi, type DashboardApi } from "./modules/dashboard";
import { httpAuditApi, mockAuditApi, type AuditApi } from "./modules/audit";
import { httpVoiceApi, mockVoiceApi, type VoiceApi } from "./modules/voice";
import { httpSearchApi, mockSearchApi, type SearchApi } from "./modules/search";
import { httpTimelineApi, mockTimelineApi, type TimelineApi } from "./modules/timeline";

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
  fundTracker: FundTrackerApi;
  documents: DocumentsApi;
  library: LibraryApi;
  storage: StorageApi;
  /** Superadmin activity email settings and today's email budget. */
  activityEmail: ActivityEmailApi;
  /** Leave requests, the team calendar, balances and (Superadmin) decisions and settings. */
  leave: LeaveApi;
  notifications: NotificationsApi;
  dashboard: DashboardApi;
  audit: AuditApi;
  /** Voice rooms, DM calls and their sockets. */
  voice: VoiceApi;
  /** Global search across modules, for the command menu. */
  search: SearchApi;
  /** Activity timelines of a person and of a project, merged from the modules' history. */
  timeline: TimelineApi;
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
      fundTracker: mockFundTrackerApi(),
      documents: mockDocumentsApi(),
      library: mockLibraryApi(),
      storage: mockStorageApi(),
      activityEmail: mockActivityEmailApi(),
      leave: mockLeaveApi(),
      notifications: mockNotificationsApi(),
      dashboard: mockDashboardApi(),
      audit: mockAuditApi(),
      voice: mockVoiceApi(),
      search: mockSearchApi(),
      timeline: mockTimelineApi(),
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
    fundTracker: httpFundTrackerApi(http),
    documents: httpDocumentsApi(http),
    library: httpLibraryApi(http),
    storage: httpStorageApi(http),
    activityEmail: httpActivityEmailApi(http),
    leave: httpLeaveApi(http),
    notifications: httpNotificationsApi(http),
    dashboard: httpDashboardApi(http),
    audit: httpAuditApi(http),
    voice: httpVoiceApi(http),
    search: httpSearchApi(http),
    timeline: httpTimelineApi(http),
    files: httpFilesApi(http),
  };
}
