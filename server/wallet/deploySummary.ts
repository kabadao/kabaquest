import { promises as fs } from 'node:fs';
import { resolve } from 'node:path';

export type DeploySummary = {
  codeHash: string;
  walletVersion: string;
  cli: string;
  signerPublicKey: string;
  createdAt: string;
};

export async function writeDeploySummary(summary: DeploySummary, outDir: string = 'data') {
  const dir = resolve(process.cwd(), outDir);
  await fs.mkdir(dir, { recursive: true });
  const file = resolve(dir, 'deploy_summary.json');
  const payload = JSON.stringify(summary, null, 2);
  await fs.writeFile(file, payload, 'utf-8');
  return file;
}

