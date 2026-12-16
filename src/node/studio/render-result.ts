import type { ExportLedger, ExportRecord } from '../../studio/production.ts';

export interface ExportResult {
  data: Uint8Array;
  mime: string;
  filename: string;
  record?: Omit<ExportRecord, 'id' | 'time' | 'sha256' | 'filename'>;
  claims?: Pick<ExportLedger, 'assetIds' | 'collectionIds'>;
  observedClaims?: Pick<ExportLedger, 'assetIds' | 'collectionIds'>;
}
