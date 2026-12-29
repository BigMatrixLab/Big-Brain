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
import { httpGitOrganizerApi, mockGitOrganizerApi, type GitOrganizerApi } from "./modules/git-organizer";
import { httpPasskeysApi, mockPasskeysApi, type PasskeysApi } from "./modules/passkeys";
import { httpLeaveApi, mockLeaveApi, type LeaveApi } from "./modules/leave";
import { httpDocumentsApi, mockDocumentsApi, type DocumentsApi } from "./modules/documents";
import { httpNotificationsApi, mockNotificationsApi, type NotificationsApi } from "./modules/notifications";
import { httpDashboardApi, mockDashboardApi, type DashboardApi } from "./modules/dashboard";
import { httpAiApi, mockAiApi, type AiApi } from "./modules/ai";
import { httpFeedbackApi, mockFeedbackApi, type FeedbackApi } from "./modules/feedback";
import { httpAuditApi, mockAuditApi, type AuditApi } from "./modules/audit";
import { httpGuestMeetingsApi, mockGuestMeetingsApi, type GuestMeetingsApi } from "./modules/guest-meetings";
import { httpVoiceApi, mockVoiceApi, type VoiceApi } from "./modules/voice";
import { httpSearchApi, mockSearchApi, type SearchApi } from "./modules/search";
import { httpClipsApi, mockClipsApi, type ClipsApi } from "./modules/clips";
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
  /** The organization's GitHub repositories, filed into git projects. */
  gitOrganizer: GitOrganizerApi;
  passkeys: PasskeysApi;
  documents: DocumentsApi;
  /** Leave requests, the team calendar, balances and (Superadmin) decisions and settings. */
  leave: LeaveApi;
  notifications: NotificationsApi;
  dashboard: DashboardApi;
  audit: AuditApi;
  /** Voice rooms, DM calls and their sockets. */
  voice: VoiceApi;
  /** Guest meetings: links for people outside Big Brain, and the public join calls. */
  guestMeetings: GuestMeetingsApi;
  /** Global search across modules, for the command menu. */
  search: SearchApi;
  /** Activity timelines of a person and of a project, merged from the modules' history. */
  timeline: TimelineApi;
  /** The Clips library: short MP4 clips with sound for chat and meetings. */
  clips: ClipsApi;
  /** The writing helper (fix grammar, polish) for card descriptions and chat messages. */
  ai: AiApi;
  /** The feedback form: each send becomes a card in the development project. */
  feedback: FeedbackApi;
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
      gitOrganizer: mockGitOrganizerApi(),
      passkeys: mockPasskeysApi(),
      documents: mockDocumentsApi(),
      leave: mockLeaveApi(),
      notifications: mockNotificationsApi(),
      dashboard: mockDashboardApi(),
      audit: mockAuditApi(),
      voice: mockVoiceApi(),
      guestMeetings: mockGuestMeetingsApi(),
      search: mockSearchApi(),
      timeline: mockTimelineApi(),
      clips: mockClipsApi(),
      ai: mockAiApi(),
      feedback: mockFeedbackApi(),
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
    gitOrganizer: httpGitOrganizerApi(http),
    passkeys: httpPasskeysApi(http),
    documents: httpDocumentsApi(http),
    leave: httpLeaveApi(http),
    notifications: httpNotificationsApi(http),
    dashboard: httpDashboardApi(http),
    audit: httpAuditApi(http),
    voice: httpVoiceApi(http),
    guestMeetings: httpGuestMeetingsApi(http),
    search: httpSearchApi(http),
    timeline: httpTimelineApi(http),
    clips: httpClipsApi(http),
    ai: httpAiApi(http),
    feedback: httpFeedbackApi(http),
    files: httpFilesApi(http),
  };
}
