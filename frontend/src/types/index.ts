export type Role = 'ADMIN' | 'RESELLER' | 'CUSTOMER';
export type VoucherStatus = 'AVAILABLE' | 'SOLD' | 'USED' | 'EXPIRED' | 'DISABLED';
export type PppoeStatus = 'ACTIVE' | 'EXPIRED' | 'SUSPENDED' | 'TERMINATED';

export interface User {
  id: string;
  username: string;
  email: string;
  fullName?: string;
  phone?: string;
  avatarUrl?: string | null;
  role: Role;
  balance: string;
  isActive?: boolean;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  user: User;
}

export interface VoucherProfile {
  id: string;
  name: string;
  umProfileName: string;
  priceCustomer: string;
  priceReseller: string;
  validity: string;
  timeLimit?: string;
  dataLimit?: string;
  isActive: boolean;
  createdAt?: string;
}

export interface VoucherCatalogItem {
  id: string;
  name: string;
  umProfileName: string;
  validity: string;
  timeLimit?: string;
  dataLimit?: string;
  price: string;
  priceCustomer: string;
  priceReseller: string;
  stock: number;
}

export interface PppoeProfile {
  id: string;
  name: string;
  umProfileName: string;
  price: string;
  rateLimit: string;
  validityDays: number;
  isActive: boolean;
}

export interface PppoeSubscription {
  id: string;
  userId: string;
  username: string;
  profileId: string;
  dueDate: string;
  status: PppoeStatus;
  suspendedAt?: string;
  terminatedAt?: string | null;
  terminationReason?: string | null;
  createdAt: string;
  user?: { id: string; username: string; fullName?: string; email?: string };
  profile?: PppoeProfile;
}

export type TransactionType = 'VOUCHER' | 'PPPOE_NEW' | 'PPPOE_RENEWAL' | 'TOPUP';
export type PaymentMethod = 'SALDO' | 'QRIS' | 'CASH';
export type TransactionStatus = 'PENDING' | 'PAID' | 'PAID_LATE' | 'FAILED' | 'EXPIRED' | 'CANCELLED';

export interface Transaction {
  id: string;
  referenceId: string;
  userId: string;
  type: TransactionType;
  paymentMethod: PaymentMethod;
  baseAmount: string;
  uniqueCode: number;
  finalAmount: string;
  balanceUsed: string;
  status: TransactionStatus;
  qrisCode?: string;
  qrisId?: string;
  gopayTrxId?: string;
  paidAt?: string;
  expiresAt: string;
  failureReason?: string;
  proofPath?: string;
  rejectionReason?: string;
  cashNote?: string;
  createdAt: string;
  voucherCode?: {
    code: string;
    profile?: { name: string; validity: string };
  };
  pppoeSub?: { username: string; profile?: { name: string } };
  user?: { id: string; username: string; fullName?: string; role: Role };
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  data?: any;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
}

export interface AppInfo {
  id: string;
  title: string;
  body: string;
  audience: 'ALL' | 'CUSTOMER' | 'RESELLER';
  createdAt: string;
  isActive?: boolean;
  createdBy?: { username: string };
}

export interface AboutSettings {
  appName: string;
  businessPhone: string;
  logoUrl: string;
  voucherBgUrl: string;
  aboutContent: string;
  chatEnabled: boolean;
}

export interface ChatPartner {
  id: string;
  username: string;
  fullName: string | null;
  role: string;
  avatarUrl?: string | null;
}

export interface ChatConversationSummary {
  id: string;
  partner: ChatPartner;
  lastMessage: string | null;
  lastMessageAt: string;
  unread: number;
  frustrated?: boolean;
  mode?: 'ADMIN' | 'AI';
  adminOnline?: boolean;
  partnerOnline?: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  body: string;
  isFromAi?: boolean;
  createdAt: string;
}

export interface PppoeInvoiceItem {
  id: string;
  period: string;
  amount: string;
  status: string;
  dueDate: string;
  paidAt: string | null;
  subscription: { username: string };
  transactions?: Array<{ id: string; status: string; paymentMethod: string; referenceId: string }>;
}
