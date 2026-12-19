export type ConnectionState = 'not_configured' | 'configured_unverified' | 'connected' | 'disconnected' | 'error';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type DeliveryStatus =
  | 'awaiting_review'
  | 'queued'
  | 'sending'
  | 'sent'
  | 'failed'
  | 'not_sent_rejected'
  | 'blocked_unconfigured';

export type DestinationType = 'verified_business_number' | 'official_business_group';

export type MessageSource = 'webhook' | 'sample';

export interface SourceChat {
  id: string;
  name: string;
  phoneOrId: string;
  category: string;
  enabled: boolean;
  isSample: boolean;
  eligibilityStatus: 'eligible_business' | 'opt_in_verified' | 'sample_preview';
  lastMessageAt: string | null;
  unreadPendingCount: number;
  totalReceivedCount: number;
  createdAt: string;
}

export interface IncomingMessage {
  id: string;
  externalMessageId: string;
  sourceChatId: string;
  sourceChatName: string;
  senderName: string;
  senderPhone: string;
  content: string;
  messageType: 'text' | 'image' | 'document' | 'template';
  receivedAt: string;
  approvalStatus: ApprovalStatus;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewNote: string | null;
  scheduledFor: string | null;
  deliveryStatus: DeliveryStatus;
  sentAt: string | null;
  metaMessageId: string | null;
  errorMessage: string | null;
  source: MessageSource;
}

export interface DestinationConfig {
  type: DestinationType;
  label: string;
  recipientId: string;
  description: string;
  connectionStatus: 'not_configured' | 'format_valid_unverified' | 'ready' | 'error';
  lastVerifiedAt: string | null;
  verificationNote: string | null;
  policyAcknowledged: boolean;
  updatedAt: string;
}

export interface ScheduleConfig {
  sendTime: string; // HH:MM (24-hour)
  timezone: string;
  isActive: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastRunSummary: string | null;
  updatedAt: string;
}

export interface ConnectionInfo {
  status: ConnectionState;
  envConfigured: {
    accessToken: boolean;
    phoneNumberId: boolean;
    businessAccountId: boolean;
    webhookVerifyToken: boolean;
    appSecret: boolean;
  };
  graphApiVersion: string;
  maskedPhoneNumberId: string | null;
  maskedBusinessAccountId: string | null;
  webhookCallbackPath: string;
  verifiedAccount: {
    verifiedName: string | null;
    displayPhoneNumber: string | null;
    qualityRating: string | null;
    codeVerificationStatus: string | null;
    accountMode: string | null;
  } | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  manuallyDisconnected: boolean;
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  kind: 'connection' | 'chat' | 'message' | 'schedule' | 'delivery' | 'duplicate' | 'auth';
  title: string;
  detail: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
}

export interface DashboardResponse {
  metrics: {
    totalConnectedChats: number;
    totalSourceChats: number;
    messagesReceived: number;
    waitingApproval: number;
    messagesScheduled: number;
    messagesSent: number;
    messagesFailed: number;
    duplicatesPrevented: number;
  };
  connection: ConnectionInfo;
  destination: DestinationConfig;
  schedule: ScheduleConfig;
  recentActivity: ActivityEvent[];
  dailyFlow: Array<{
    date: string;
    label: string;
    received: number;
    approved: number;
    rejected: number;
    sent: number;
  }>;
  queueBreakdown: Array<{
    name: string;
    count: number;
    fill: string;
  }>;
  hasSampleData: boolean;
}

export interface AuthStatusResponse {
  configured: boolean;
  needsSetup: boolean;
  envPasscodeActive: boolean;
  emailHint: string | null;
}

export interface AuthenticatedUser {
  email: string;
  name: string;
  role: 'Admin';
}

export type NavSection =
  | 'dashboard'
  | 'connections'
  | 'chats'
  | 'review'
  | 'destination'
  | 'schedule'
  | 'history';
