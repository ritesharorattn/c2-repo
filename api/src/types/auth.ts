export interface CurrentUserIdentity {
  userId: string;
  teamId: string;
  apiKeyId: string | null;
  name: string;
  email: string;
  teamName: string;
}