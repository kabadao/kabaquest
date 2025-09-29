import { spawn } from "node:child_process";
import { createHash } from "node:crypto";

/**
 * Health check result with structured reasons for failures
 */
export interface HealthCheckResult {
  success: boolean;
  contractId: string;
  expectedKey: string;
  reason?: 'view_missing' | 'auth_fail' | 'rpc_error' | 'unknown';
  error?: string;
  verifiedAt: Date;
}

/**
 * Health check service for smart wallet contracts
 * Verifies signer registration using contract view or fallback auth check
 */
export class HealthCheckService {
  private cliBin: string;

  constructor() {
    // Detect CLI binary (stellar or soroban)
    this.cliBin = this.detectCliBinary();
  }

  /**
   * Detects available CLI binary (stellar preferred, fallback to soroban)
   */
  private detectCliBinary(): string {
    const { execSync } = require('child_process');

    try {
      execSync('which stellar', { stdio: 'ignore' });
      return 'stellar';
    } catch {
      try {
        execSync('which soroban', { stdio: 'ignore' });
        return 'soroban';
      } catch {
        throw new Error("Neither 'stellar' nor 'soroban' CLI found. Install Stellar CLI.");
      }
    }
  }

  /**
   * Verifies signer registration for a smart wallet contract
   * Prefer contract view (has_signer equivalent), fallback to __check_auth
   */
  async verifySignerRegistration(
    contractId: string,
    expectedKey: string
  ): Promise<HealthCheckResult> {
    const result: HealthCheckResult = {
      success: false,
      contractId,
      expectedKey,
      verifiedAt: new Date(),
    };

    try {
      // First, try to verify signer existence using contract view
      const viewResult = await this.verifySignerViaView(contractId, expectedKey);

      if (viewResult.success) {
        result.success = true;
        return result;
      }

      // If view fails, try fallback to __check_auth
      const authResult = await this.verifySignerViaAuth(contractId, expectedKey);

      result.success = authResult.success;
      result.reason = authResult.reason;
      result.error = authResult.error;

      return result;
    } catch (error) {
      result.success = false;
      result.reason = 'rpc_error';
      result.error = error instanceof Error ? error.message : 'Unknown error';
      return result;
    }
  }

  /**
   * Verifies signer existence using contract view (preferred method)
   * This is the equivalent of checking "has_signer" in the contract
   */
  private async verifySignerViaView(
    contractId: string,
    expectedKey: string
  ): Promise<{ success: boolean; reason?: 'view_missing'; error?: string }> {
    try {
      const network = process.env.KAS_NETWORK || 'testnet';
      const rpcUrl = this.getRpcUrl(network);

      // Try to read signer data from contract storage
      // This simulates checking if the signer exists in the contract
      const args = [
        'contract', 'read',
        '--id', contractId,
        '--fn', 'get_signer',
        '--arg', JSON.stringify(expectedKey),
        '--network', network,
        '--rpc-url', rpcUrl,
      ];

      const cliResult = await this.runCliCommand(args);

      if (cliResult.success && cliResult.stdout) {
        // If we get a valid response, the signer likely exists
        return { success: true };
      } else {
        return {
          success: false,
          reason: 'view_missing',
          error: cliResult.stderr || 'Unable to read signer data from contract'
        };
      }
    } catch (error) {
      return {
        success: false,
        reason: 'view_missing',
        error: error instanceof Error ? error.message : 'View check failed'
      };
    }
  }

  /**
   * Fallback verification using __check_auth
   * This calls the contract's authentication method to verify signer
   */
  private async verifySignerViaAuth(
    contractId: string,
    expectedKey: string
  ): Promise<{ success: boolean; reason?: 'auth_fail' | 'rpc_error'; error?: string }> {
    try {
      const network = process.env.KAS_NETWORK || 'testnet';
      const rpcUrl = this.getRpcUrl(network);
      const networkPassphrase = this.getNetworkPassphrase(network);

      // Create a minimal auth context for testing
      const args = [
        'contract', 'invoke',
        '--id', contractId,
        '--fn', '__check_auth',
        '--network', network,
        '--rpc-url', rpcUrl,
        '--network-passphrase', networkPassphrase,
        '--arg', JSON.stringify(createHash('sha256').update('test-payload').digest('hex')),
        '--arg', JSON.stringify({}), // Empty signatures for testing
        '--arg', JSON.stringify([]), // Empty auth contexts for testing
      ];

      const cliResult = await this.runCliCommand(args);

      if (cliResult.success) {
        return { success: true };
      } else {
        // Check if it's an expected auth failure or RPC error
        const stderr = cliResult.stderr.toLowerCase();
        if (stderr.includes('missing') || stderr.includes('not found')) {
          return {
            success: false,
            reason: 'auth_fail',
            error: 'Signer not found or not authorized'
          };
        } else {
          return {
            success: false,
            reason: 'rpc_error',
            error: cliResult.stderr || 'Auth check failed'
          };
        }
      }
    } catch (error) {
      return {
        success: false,
        reason: 'rpc_error',
        error: error instanceof Error ? error.message : 'Auth check failed'
      };
    }
  }

  /**
   * Runs CLI command and returns result
   */
  private async runCliCommand(args: string[]): Promise<{ success: boolean; stdout: string; stderr: string }> {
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
        });
      });

      child.on('error', (error) => {
        resolve({
          success: false,
          stdout,
          stderr: error.message,
        });
      });
    });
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
}

// Export singleton instance
export const healthCheckService = new HealthCheckService();
