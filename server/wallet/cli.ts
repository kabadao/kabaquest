import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { join, resolve } from "node:path";

export interface DeployInput {
  wasm: string; // Path to WASM file
  salt: string;  // Salt for deterministic deployment
  deployer: string; // Deployer secret key
}

export interface DeployResult {
  contractId: string;
  codeHash: string;
  success: boolean;
  error?: string;
}

export interface EventsResult {
  events: any[];
  success: boolean;
  error?: string;
}

/**
 * Build cache entry for WASM artifacts
 */
interface BuildCacheEntry {
  codeHash: string;
  wasmPath: string;
  builtAt: Date;
}

/**
 * CLI wrapper for Stellar/Soroban CLI with build caching and deploy helpers
 */
export class CliWrapper {
  private cache: Map<string, BuildCacheEntry> = new Map();
  private cliBin: string;

  constructor() {
    // Detect CLI binary (stellar or soroban)
    this.cliBin = this.detectCliBinary();
  }

  /**
   * Detects available CLI binary (stellar preferred, fallback to soroban)
   */
  private detectCliBinary(): string {
    const { spawn } = require('child_process');
    const { execSync } = require('child_process');

    try {
      // Try stellar first (new CLI)
      execSync('which stellar', { stdio: 'ignore' });
      return 'stellar';
    } catch {
      try {
        // Fallback to soroban (old CLI)
        execSync('which soroban', { stdio: 'ignore' });
        return 'soroban';
      } catch {
        throw new Error("Neither 'stellar' nor 'soroban' CLI found. Install Stellar CLI.");
      }
    }
  }

  /**
   * Builds WASM if needed, using code hash for caching
   * Returns path to WASM file and its code hash
   */
  async buildIfNeeded(sourcePath?: string): Promise<{ wasmPath: string; codeHash: string }> {
    const contractsDir = resolve(process.cwd(), 'vendor/passkey-kit/contracts');
    const targetDir = join(contractsDir, 'target/wasm32v1-none/release');
    const wasmPath = join(targetDir, 'smart_wallet.wasm');

    // Check if already built and cached
    try {
      const stats = await fs.stat(wasmPath);
      const wasmContent = await fs.readFile(wasmPath);
      const codeHash = createHash('sha256').update(wasmContent).digest('hex');

      // Check cache for this hash
      const cached = this.cache.get(codeHash);
      if (cached && cached.builtAt.getTime() === stats.mtime.getTime()) {
        return { wasmPath, codeHash };
      }
    } catch {
      // File doesn't exist, need to build
    }

    // Build WASM
    await this.buildWasm(contractsDir);

    // Verify build succeeded
    if (!await this.fileExists(wasmPath)) {
      throw new Error(`WASM build failed: ${wasmPath} not found`);
    }

    // Calculate hash and cache
    const wasmContent = await fs.readFile(wasmPath);
    const codeHash = createHash('sha256').update(wasmContent).digest('hex');
    const stats = await fs.stat(wasmPath);

    this.cache.set(codeHash, {
      codeHash,
      wasmPath,
      builtAt: stats.mtime,
    });

    return { wasmPath, codeHash };
  }

  /**
   * Deploys smart wallet contract with given parameters
   */
  async deploySmartWallet(input: DeployInput): Promise<DeployResult> {
    try {
      const { wasmPath, codeHash } = await this.buildIfNeeded();

      // Prepare deploy command
      const network = process.env.KAS_NETWORK || 'testnet';
      const rpcUrl = this.getRpcUrl(network);
      const networkPassphrase = this.getNetworkPassphrase(network);

      const args = [
        'contract', 'deploy',
        '--wasm', wasmPath,
        '--network', network,
        '--rpc-url', rpcUrl,
        '--network-passphrase', networkPassphrase,
        '--secret-key', input.deployer,
        '--salt', input.salt,
      ];

      const result = await this.runCliCommand(args);

      if (!result.success) {
        return {
          contractId: '',
          codeHash,
          success: false,
          error: result.error || 'Deployment failed',
        };
      }

      // Parse contract ID from output
      const contractId = this.parseContractId(result.stdout);

      return {
        contractId,
        codeHash,
        success: true,
      };
    } catch (error) {
      return {
        contractId: '',
        codeHash: '',
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Gets events for a contract
   */
  async getEvents(contractId: string): Promise<EventsResult> {
    try {
      const network = process.env.KAS_NETWORK || 'testnet';
      const rpcUrl = this.getRpcUrl(network);

      const args = [
        'contract', 'read',
        '--id', contractId,
        '--fn', 'get_events',
        '--network', network,
        '--rpc-url', rpcUrl,
      ];

      const result = await this.runCliCommand(args);

      if (!result.success) {
        return {
          events: [],
          success: false,
          error: result.error || 'Failed to get events',
        };
      }

      // Parse events from output (assuming JSON format)
      try {
        const events = JSON.parse(result.stdout);
        return {
          events,
          success: true,
        };
      } catch {
        return {
          events: [],
          success: false,
          error: 'Failed to parse events JSON',
        };
      }
    } catch (error) {
      return {
        events: [],
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Builds WASM artifacts using cargo
   */
  private async buildWasm(contractsDir: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn('cargo', [
        'build',
        '--target', 'wasm32v1-none',
        '--release',
        '-p', 'smart-wallet',
      ], {
        cwd: contractsDir,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';

      child.stdout?.on('data', (data) => {
        stdout += data.toString();
      });

      child.stderr?.on('data', (data) => {
        stderr += data.toString();
      });

      child.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`Cargo build failed: ${stderr}`));
        }
      });

      child.on('error', (error) => {
        reject(new Error(`Failed to start cargo: ${error.message}`));
      });
    });
  }

  /**
   * Runs CLI command and returns result
   */
  private async runCliCommand(args: string[]): Promise<{ success: boolean; stdout: string; stderr: string; error?: string }> {
    return new Promise((resolve) => {
      const child = spawn(this.cliBin, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';

      child.stdout?.on('data', (data) => {
        stdout += data.toString();
      });

      child.stderr?.on('data', (data) => {
        stderr += data.toString();
      });

      child.on('close', (code) => {
        resolve({
          success: code === 0,
          stdout,
          stderr,
          error: code !== 0 ? stderr : undefined,
        });
      });

      child.on('error', (error) => {
        resolve({
          success: false,
          stdout,
          stderr: error.message,
          error: error.message,
        });
      });
    });
  }

  /**
   * Parses contract ID from CLI output
   */
  private parseContractId(output: string): string {
    // Look for contract ID pattern (C[ALPHANUMERIC]{55})
    const match = output.match(/C[A-Z0-9]{55}/);
    return match ? match[0] : '';
  }

  /**
   * Gets RPC URL for network
   */
  private getRpcUrl(network: string): string {
    const urlMap: Record<string, string> = {
      'testnet': 'https://soroban-testnet.stellar.org',
      'mainnet': 'https://soroban.stellar.org',
    };
    return urlMap[network] || urlMap.testnet;
  }

  /**
   * Gets network passphrase for network
   */
  private getNetworkPassphrase(network: string): string {
    const passphraseMap: Record<string, string> = {
      'testnet': 'Test SDF Network ; September 2015',
      'mainnet': 'Public Global Stellar Network ; September 2015',
    };
    return passphraseMap[network] || passphraseMap.testnet;
  }

  /**
   * Checks if file exists
   */
  private async fileExists(path: string): Promise<boolean> {
    try {
      await fs.access(path);
      return true;
    } catch {
      return false;
    }
  }
}

// Export singleton instance
export const cliWrapper = new CliWrapper();
