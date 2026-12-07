export interface PassportDetails {
  givenName: string;
  surname: string;
  passportNumber: string;
  dateOfBirth: string;
  expiryDate: string;
  personalNumber: string;
  phoneNumber: string;
  yopmail: string;
  mailAndPassword: string;
}

export type PassportFieldKey = keyof PassportDetails;

export interface ExtractionResponse extends PassportDetails {
  uncertainFields: PassportFieldKey[];
  lowQualityWarning: string;
  mrzCrossChecked: boolean;
}

export interface PassportRecord extends PassportDetails {
  id: string;
  processedAt: string; // ISO timestamp of original processing
  processedAtText: string; // Formatted DD/MM/YYYY HH:mm
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  lastUpdatedAt: string; // ISO timestamp
  ownerId?: string;
  ownerEmail?: string;
  syncedToCloud?: boolean;
}

export interface UploadedImageState {
  dataUrl: string;
  mimeType: string;
  fileName: string;
  width: number;
  height: number;
  sizeBytes: number;
}
