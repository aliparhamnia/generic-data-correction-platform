import type { CorrectionSpec } from "./schema";

export type SpecLoadIssue = {
  file?: string;
  id?: string;
  errors: string[];
};

export type SpecRecord = {
  spec: CorrectionSpec;
  source: "filesystem" | "database";
  valid: true;
};

export type InvalidSpecRecord = {
  spec?: Partial<CorrectionSpec>;
  source: "filesystem" | "database";
  valid: false;
  issues: SpecLoadIssue;
};

export interface SpecProvider {
  list(): Promise<Array<SpecRecord | InvalidSpecRecord>>;
  getById(id: string): Promise<SpecRecord | InvalidSpecRecord | null>;
}
