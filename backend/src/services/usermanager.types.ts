export interface UMProfileInput {
  name: string;
  validity: string;       // format RouterOS: "1d", "7d", "30d"
  price?: number;
}

export interface UMLimitationInput {
  name: string;
  rateLimitRx?: string;
  rateLimitTx?: string;
  uptimeLimit?: string;
  transferLimit?: string;
}

export interface UMUserInput {
  name: string;
  password: string;
  profile: string;
  sharedUsers?: number;
  disabled?: boolean;
}