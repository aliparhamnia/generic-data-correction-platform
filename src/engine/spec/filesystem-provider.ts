import { promises as fs } from "fs";
import path from "path";
import { correctionSpecSchema, type CorrectionSpec } from "./schema";
import type { InvalidSpecRecord, SpecProvider, SpecRecord } from "./provider";

function asIssues(error: unknown): string[] {
  if (error && typeof error === "object" && "issues" in error) {
    const issues = (error as { issues: Array<{ path: (string | number)[]; message: string }> }).issues;
    return issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  }
  if (error instanceof Error) {
    return [error.message];
  }
  return ["unknown spec error"];
}

export class FileSystemSpecProvider implements SpecProvider {
  constructor(private readonly dir: string) {}

  async list(): Promise<Array<SpecRecord | InvalidSpecRecord>> {
    let files: string[] = [];
    try {
      files = (await fs.readdir(this.dir)).filter((file) => file.endsWith(".json"));
    } catch (error) {
      return [
        {
          valid: false,
          source: "filesystem",
          issues: { errors: asIssues(error) },
        },
      ];
    }

    const results: Array<SpecRecord | InvalidSpecRecord> = [];
    for (const file of files) {
      results.push(await this.loadFile(path.join(this.dir, file), file));
    }
    return results;
  }

  async getById(id: string): Promise<SpecRecord | InvalidSpecRecord | null> {
    const all = await this.list();
    return (
      all.find((item) => {
        if (item.valid) {
          return item.spec.id === id;
        }
        return item.spec?.id === id;
      }) ?? null
    );
  }

  private async loadFile(fullPath: string, file: string): Promise<SpecRecord | InvalidSpecRecord> {
    try {
      const raw = await fs.readFile(fullPath, "utf8");
      const json: unknown = JSON.parse(raw);
      const parsed = correctionSpecSchema.safeParse(json);
      if (!parsed.success) {
        return {
          valid: false,
          source: "filesystem",
          spec: json as Partial<CorrectionSpec>,
          issues: { file, id: (json as { id?: string }).id, errors: asIssues(parsed.error) },
        };
      }
      return { valid: true, source: "filesystem", spec: parsed.data };
    } catch (error) {
      return {
        valid: false,
        source: "filesystem",
        issues: { file, errors: asIssues(error) },
      };
    }
  }
}

export class DatabaseSpecProvider implements SpecProvider {
  async list(): Promise<Array<SpecRecord | InvalidSpecRecord>> {
    return [];
  }

  async getById(): Promise<SpecRecord | InvalidSpecRecord | null> {
    return null;
  }
}
