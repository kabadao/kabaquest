import type { Express } from "express";
import express from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import * as schema from "@shared/schema";
import { db } from "./db";
import { eq } from "drizzle-orm";
import type {
  RegistrationResponseJSON,
  AuthenticationResponseJSON,
} from '@simplewebauthn/server';
import { passkeyServer } from './passkeyServer';
import { randomBytes } from 'crypto';
import { ethers } from 'ethers';
import { createSbtRouter } from './controllers/sbtController';
import { createSbtContractClient } from './services/sbtContract';
import { walletOrchestrator } from './wallet/WalletOrchestrator';
import { createKasRouter } from './controllers/kasController';
import { createTokenReturnRouter } from './controllers/tokenReturnController';
import { createKasContractClient } from './services/kasContract';
import { requireAdmin } from './middleware/requireAdmin';
import { signParticipantToken } from './auth/participantToken';
import { requireParticipantAuth } from './middleware/requireParticipantAuth';
import {
  getResolvedSubmissionMode,
  getResolvedSubmissionModeSource,
  getTokenReturnConfig,
} from './config/tokenReturn';

const PASSKEY_EVENT_TYPES = new Set(['register', 'authenticate']);
const PASSKEY_EVENT_RESULTS = new Set(['success', 'failure']);
// Schema-level validation imports removed; using storage and simple runtime checks for demo

// NOTE: challenge and authenticator state are managed inside passkeyServer (in-memory). Use Redis for production.

export async function registerRoutes(app: Express): Promise<Server> {
  const tokenConfig = getTokenReturnConfig();
  const submissionMode = getResolvedSubmissionMode();
  const submissionModeSource = getResolvedSubmissionModeSource();

  console.info('[token-return][config] submission mode resolved', JSON.stringify({
    mode: submissionMode,
    source: submissionModeSource,
    launchtubeConfigured: Boolean(tokenConfig.launchtubeUrl && tokenConfig.launchtubeJwt),
  }));

  // Middleware to parse JSON
  app.use('/api', express.json());

  // CORS for frontend
  app.use('/api', (req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.sendStatus(200);
    } else {
      next();
    }
  });

  app.use(
    '/api/sbt',
    createSbtRouter({
      storage,
      contract: createSbtContractClient(),
      adminToken: process.env.SBT_ADMIN_TOKEN ?? process.env.ADMIN_API_TOKEN ?? null,
    }),
  );

  // Admin-protected KAS endpoints
  app.use(
    '/api/kas',
    requireAdmin,
    createKasRouter({
      storage,
      contract: createKasContractClient(),
    }),
  );

  // Token Return (participant endpoints)
  app.use(
    '/api/token-return',
    requireParticipantAuth,
    createTokenReturnRouter({
      storage,
    }),
  );

  app.get('/api/kas/debug', (_req, res) => {
    const controllerId = process.env.KAS_CONTROLLER_CONTRACT_ID ?? null;
    const defaultEventId = process.env.DEFAULT_EVENT_ID ?? null;
    const clientMode = submissionMode;
    res.json({ controllerId, defaultEventId, clientMode });
  });
  // Quest 1: Passkey Authentication Routes
  // Generate passkey registration options
  app.post('/api/passkey/register/begin', async (req, res) => {
    try {
      // 仕様: 一時IDではなく、事前にユーザー候補（email未確定）を作成せずに
      // WebAuthn userId はセッションスコープのエフェメラルIDで発行する
      const ephemeralUserId = `ep_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const options = await passkeyServer.generateRegistrationOptions(ephemeralUserId);
      res.json({ ...options, userId: ephemeralUserId });
    } catch (error) {
      console.error('Error generating registration options:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Verify passkey registration
  app.post('/api/passkey/register/complete', async (req, res) => {
    try {
      const { userId, credential } = req.body as { userId?: string; credential?: RegistrationResponseJSON };
      if (!userId || !credential) {
        return res.status(400).json({ error: 'userId and credential are required' });
      }

      // 1) Verify attestation with SimpleWebAuthn
      const verification = await passkeyServer.verifyRegistration(userId, credential as RegistrationResponseJSON);
      if (!verification.verified || !verification.registrationInfo) {
        return res.status(400).json({ error: 'Registration verification failed' });
      }

      const reg = verification.registrationInfo;
      const credentialId = reg.credential.id; // base64url string
      const publicKeyB64 = Buffer.from(reg.credential.publicKey).toString('base64');
      const counter = reg.credential.counter ?? 0;

      // 2) Enforce uniqueness on user_passkeys.credential_id
      const existing = await storage.getUserPasskeyByCredentialId(credentialId);
      if (existing) {
        return res.status(409).json({ error: 'Credential already registered' });
      }

      // 3) Create user without email (email will be added later in Quest 2)
      const tempEmail = `temp_${userId}@temp.local`;
      const [user] = await db.insert(schema.users).values({ 
        email: tempEmail, 
        displayName: `User_${userId.slice(-8)}` 
      }).returning();

      // 4) Persist user_passkeys row
      await storage.createUserPasskey({ 
        userId: user.id, 
        credentialId, 
        publicKey: publicKeyB64, 
        counter, 
        deviceInfo: { ua: req.headers['user-agent'] ?? '' } 
      });

      // 5) Call WalletOrchestrator to create/reuse wallet
      const orchestratorResult = await walletOrchestrator.createOrReuseWallet({
        userId: user.id,
        credentialId,
        publicKey: publicKeyB64,
        rpId: process.env.PASSKEY_RP_ID || 'localhost',
        origin: process.env.PASSKEY_ORIGIN || 'http://localhost:3000',
      });

      // 6) Create contract wallet (unique per user) and event participant
      const resolvedContractId = orchestratorResult.contractId ?? null;
      const walletAddress = resolvedContractId ?? ethers.Wallet.createRandom().address;
      const participant = await storage.createParticipant({
        email: tempEmail,
        walletAddress,
        contractId: resolvedContractId,
        passkeyCredentialId: credentialId,
        passkeyPublicKey: publicKeyB64,
        questProgress: {
          quest1_wallet_created: true,
          quest2_email_verified: false, // Email will be added later
          quest3_nft_minted: false,
          quest4_qr_generated: false,
          quest5_tokens_sent: false,
        },
      });

      // 6) Audit log (passkey_events)
      await storage.logPasskeyEvent({ 
        userId: user.id, 
        eventType: 'register', 
        credentialId, 
        result: 'success', 
        deviceInfo: { platform: 'web', ua: req.headers['user-agent'] ?? '' } 
      });

      const authToken = signParticipantToken({
        participantId: participant.id,
        userId: participant.userId,
        walletAddress,
        walletContractId: orchestratorResult.contractId ?? participant.contractId ?? null,
        credentialId,
        displayName: participant.displayName ?? null,
        questProgress: participant.questProgress ?? {},
      });

      res.json({
        verified: true,
        participant,
        wallet: {
          state: orchestratorResult.walletState,
          contractId: orchestratorResult.contractId,
          version: orchestratorResult.walletVersion,
          codeHash: orchestratorResult.codeHash,
          lastVerifiedAt: orchestratorResult.lastVerifiedAt,
        },
        authToken,
      });
    } catch (error) {
      console.error('Error verifying registration:', error);
      if (error instanceof Error) {
        console.error('Error details:', error.message);
        console.error('Stack trace:', error.stack);
      }
      // Attempt to record failure if we can infer partial information
      try {
        const { userId, credential } = req.body ?? {};
        const cid = credential?.id ?? '';
        if (userId && cid) {
          // user unknown here; cannot map to userId before user creation reliably
        }
      } catch {}
      res.status(500).json({
        error: 'Internal server error',
        details: error instanceof Error ? error.message : 'unexpected_error',
      });
    }
  });

  // Begin authentication
  app.post('/api/passkey/authenticate/begin', async (req, res) => {
    try {
      const { userId, credentialId } = req.body as { userId?: string; credentialId?: string };

      let allowCredentialIds: string[] = [];
      if (credentialId) {
        allowCredentialIds = [credentialId];
      } else if (userId) {
        const passkeys = await storage.getUserPasskeysByUserId(userId);
        allowCredentialIds = passkeys.map((pk) => pk.credentialId);
        if (allowCredentialIds.length === 0) {
          return res.status(404).json({ error: 'No passkeys registered for user' });
        }
      }

      const { userId: challengeUserId, options } = await passkeyServer.generateAuthenticationOptions({
        challengeUserId: userId,
        allowCredentialIds,
      });

      res.json({ userId: challengeUserId, ...options });
    } catch (error) {
      console.error('Error generating authentication options:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Complete authentication
  app.post('/api/passkey/authenticate/complete', async (req, res) => {
    try {
      const { userId: challengeUserId, credential } = req.body as {
        userId?: string;
        credential?: AuthenticationResponseJSON;
      };

      if (!challengeUserId || !credential) {
        return res.status(400).json({ error: 'userId and credential are required' });
      }

      const credentialId = credential.id || credential.rawId;
      if (!credentialId) {
        return res.status(400).json({ error: 'credential id is required' });
      }

      const storedPasskey = await storage.getUserPasskeyByCredentialId(credentialId);
      if (!storedPasskey) {
        return res.status(404).json({ error: 'Passkey not registered' });
      }

      const deviceInfo = { ua: req.headers['user-agent'] ?? '' };

      const verification = await passkeyServer.verifyAuthentication({
        challengeUserId,
        credential,
        expectedCredential: {
          credentialId: storedPasskey.credentialId,
          publicKey: storedPasskey.publicKey,
          counter: storedPasskey.counter,
        },
      });

      if (!verification.verified) {
        await storage.logPasskeyEvent({
          userId: storedPasskey.userId,
          eventType: 'authenticate',
          credentialId: storedPasskey.credentialId,
          result: 'failure',
          errorCode: 'assertion-invalid',
          deviceInfo,
        });
        return res.status(400).json({ error: 'Authentication failed' });
      }

      const newCounter = verification.authenticationInfo?.newCounter;
      await storage.updateUserPasskeyUsage({
        credentialId: storedPasskey.credentialId,
        counter: typeof newCounter === 'number' ? newCounter : undefined,
      });

      await storage.updateUserLastLogin(storedPasskey.userId);

      await storage.logPasskeyEvent({
        userId: storedPasskey.userId,
        eventType: 'authenticate',
        credentialId: storedPasskey.credentialId,
        result: 'success',
        deviceInfo,
      });

      console.info('Passkey authentication successful', {
        userId: storedPasskey.userId,
        credentialId: storedPasskey.credentialId,
      });
      const participant = await storage.getParticipantByUserId(storedPasskey.userId);
      if (!participant) {
        return res.status(404).json({ error: 'participant_not_found' });
      }
      const orchestratorResult = await walletOrchestrator.createOrReuseWallet({
        userId: storedPasskey.userId,
        credentialId: storedPasskey.credentialId,
        publicKey: storedPasskey.publicKey,
        rpId: process.env.PASSKEY_RP_ID || 'localhost',
        origin: process.env.PASSKEY_ORIGIN || 'http://localhost:3000',
      });

      const authToken = signParticipantToken({
        participantId: participant.id,
        userId: participant.userId,
        walletAddress: participant.walletAddress ?? null,
        walletContractId: orchestratorResult.contractId ?? participant.contractId ?? null,
        credentialId: participant.passkeyCredentialId ?? storedPasskey.credentialId,
        displayName: participant.displayName ?? null,
        questProgress: participant.questProgress ?? {},
      });

      res.json({
        verified: true,
        credentialId: storedPasskey.credentialId,
        participant,
        wallet: {
          state: orchestratorResult.walletState,
          contractId: orchestratorResult.contractId,
          version: orchestratorResult.walletVersion,
          codeHash: orchestratorResult.codeHash,
          lastVerifiedAt: orchestratorResult.lastVerifiedAt,
        },
        authToken,
      });
    } catch (error) {
      console.error('Error verifying authentication:', error);
      try {
        const deviceInfo = { ua: req.headers['user-agent'] ?? '' };
        const fallbackCredentialId = req.body?.credential?.id ?? req.body?.credential?.rawId;
        if (fallbackCredentialId) {
          const storedPasskey = await storage.getUserPasskeyByCredentialId(fallbackCredentialId);
          if (storedPasskey) {
            await storage.logPasskeyEvent({
              userId: storedPasskey.userId,
              eventType: 'authenticate',
              credentialId: storedPasskey.credentialId,
              result: 'failure',
              errorCode: error instanceof Error ? error.message : 'unknown_error',
              deviceInfo,
            });
          }
        }
      } catch (logError) {
        console.error('Error logging authentication failure:', logError);
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.post('/api/passkeys/log', async (req, res) => {
    try {
      const payload = req.body as {
        userId?: string;
        credentialId?: string;
        eventType?: string;
        result?: string;
        errorCode?: string | null;
        deviceInfo?: { platform?: string; authenticatorAttachment?: string };
      };

      const eventType = payload.eventType?.toLowerCase();
      const result = payload.result?.toLowerCase();
      const credentialId = payload.credentialId?.trim();

      if (!credentialId) {
        return res.status(400).json({ error: 'credentialId is required' });
      }

      if (!eventType || !PASSKEY_EVENT_TYPES.has(eventType)) {
        return res.status(400).json({ error: 'eventType must be register or authenticate' });
      }

      if (!result || !PASSKEY_EVENT_RESULTS.has(result)) {
        return res.status(400).json({ error: 'result must be success or failure' });
      }

      const storedPasskey = await storage.getUserPasskeyByCredentialId(credentialId);
      if (!storedPasskey) {
        return res.status(404).json({ error: 'Passkey not found' });
      }

      if (payload.userId && payload.userId !== storedPasskey.userId) {
        return res.status(409).json({ error: 'userId does not match credential' });
      }

      const uaHeader = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
      const limitedUa = uaHeader.slice(0, 255);
      const sanitizedDeviceInfo: Record<string, string> = {
        ua: limitedUa,
        source: 'manual-log',
      };

      if (payload.deviceInfo?.platform) {
        sanitizedDeviceInfo.platform = payload.deviceInfo.platform.slice(0, 50);
      }

      if (payload.deviceInfo?.authenticatorAttachment) {
        sanitizedDeviceInfo.authenticatorAttachment = payload.deviceInfo.authenticatorAttachment.slice(0, 50);
      }

      const event = await storage.logPasskeyEvent({
        userId: storedPasskey.userId,
        eventType: eventType as 'register' | 'authenticate',
        credentialId: storedPasskey.credentialId,
        result: result as 'success' | 'failure',
        errorCode: payload.errorCode ?? null,
        deviceInfo: sanitizedDeviceInfo,
      });

      res.json({
        success: true,
        event,
      });
    } catch (error) {
      console.error('Error logging passkey event:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Quest 2: Email Collection Route
  app.post('/api/participant/email', async (req, res) => {
    try {
      const { participantId, email } = req.body;
      
      if (!email) {
        return res.status(400).json({ error: 'Email is required' });
      }

      const participant = await storage.getParticipant(participantId);
      if (!participant) {
        return res.status(404).json({ error: 'Participant not found' });
      }

      // Check if email is already taken by another participant
      const existingParticipant = await storage.getParticipantByEmail(email);
      if (existingParticipant && existingParticipant.id !== participantId) {
        return res.status(400).json({ error: 'Email is already registered' });
      }

      // Update participant email and quest progress
      const updatedProgress = {
        ...participant.questProgress as any,
        quest2_email_verified: true,
      };

      // Update both progress and email via storage
      await storage.updateParticipantProgress(participantId, updatedProgress);
      const participantWithEmail = await storage.updateParticipantEmail(participantId, email);

      res.json({
        success: true,
        participant: {
          ...participantWithEmail,
          questProgress: updatedProgress,
        },
      });
    } catch (error) {
      console.error('Error updating email:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Quest 3: NFT Minting Route
  app.post('/api/nft/mint', async (req, res) => {
    try {
      const { participantId, questNumber } = req.body;
      
      const participant = await storage.getParticipant(participantId);
      if (!participant) {
        return res.status(404).json({ error: 'Participant not found' });
      }

      // Generate NFT metadata
      const metadata = {
        name: `KabaDAO Quest ${questNumber} Completion`,
        description: `Certificate proving completion of Quest ${questNumber} in the KabaDAO blockchain adventure.`,
        image: 'https://your-domain.com/nft-image.png', // Update with actual image URL
        attributes: [
          { trait_type: 'Quest Number', value: questNumber },
          { trait_type: 'Participant', value: participant.email },
          { trait_type: 'Completion Date', value: new Date().toISOString() },
          { trait_type: 'Network', value: 'Ethereum Sepolia' },
        ],
        questNumber,
        participantEmail: participant.email,
        completedAt: new Date().toISOString(),
      };

      // Create NFT record (simulate minting)
      const tokenId = Math.floor(Math.random() * 1000000).toString();
      const contractAddress = '0x1234567890123456789012345678901234567890'; // Mock contract address
      
      const nftRecord = await storage.createNftRecord({
        participantId,
        tokenId,
        contractAddress,
        metadata,
        transactionHash: `0x${randomBytes(32).toString('hex')}`,
      });

      // Update quest progress
      const updatedProgress = {
        ...participant.questProgress as any,
        quest3_nft_minted: true,
      };

      await storage.updateParticipantProgress(participantId, updatedProgress);

      res.json({
        success: true,
        nft: nftRecord,
        metadata,
      });
    } catch (error) {
      console.error('Error minting NFT:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Quest 4: QR Code Generation (client-side, just update progress)
  app.post('/api/qr/generate', async (req, res) => {
    try {
      const { participantId } = req.body;
      
      const participant = await storage.getParticipant(participantId);
      if (!participant) {
        return res.status(404).json({ error: 'Participant not found' });
      }

      // Update quest progress
      const updatedProgress = {
        ...participant.questProgress as any,
        quest4_qr_generated: true,
      };

      const updatedParticipant = await storage.updateParticipantProgress(participantId, updatedProgress);

      res.json({
        success: true,
        walletAddress: participant.walletAddress,
        participant: updatedParticipant,
      });
    } catch (error) {
      console.error('Error generating QR:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Quest 5: Token Sending Route
  app.post('/api/tokens/send', async (req, res) => {
    try {
      const { participantId, toAddress, amount } = req.body;
      
      const participant = await storage.getParticipant(participantId);
      if (!participant) {
        return res.status(404).json({ error: 'Participant not found' });
      }

      // Create transaction record (simulate sending)
      const transactionRecord = await storage.createTransaction({
        participantId,
        fromAddress: participant.walletAddress!,
        toAddress,
        amount: amount.toString(),
        transactionHash: `0x${randomBytes(32).toString('hex')}`,
        status: 'confirmed',
        assetCode: 'KAS',
      });

      // Update quest progress - all quests completed!
      const updatedProgress = {
        ...participant.questProgress as any,
        quest5_tokens_sent: true,
      };

      const updatedParticipant = await storage.updateParticipantProgress(participantId, updatedProgress);

      // Mark quest as completed
      if (updatedParticipant) {
        await storage.updateParticipantProgress(participantId, updatedProgress);
      }

      res.json({
        success: true,
        transaction: transactionRecord,
        participant: updatedParticipant,
        prizeAwarded: true, // Simulate prize award
      });
    } catch (error) {
      console.error('Error sending tokens:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Operations endpoints
  const opsRouter = express.Router();
  opsRouter.use(express.json());

  // Reconcile wallet state (idempotent with user_id key)
  opsRouter.post('/passkey/reconcile', async (req, res) => {
    try {
      const { userId, credentialId } = req.body as { userId?: string; credentialId?: string };

      if (!userId) {
        return res.status(400).json({ error: 'userId is required' });
      }

      // Find passkey for this user if credentialId not provided
      let targetCredentialId = credentialId;
      if (!targetCredentialId) {
        const passkeys = await storage.getUserPasskeysByUserId(userId);
        if (passkeys.length === 0) {
          return res.status(404).json({ error: 'No passkeys found for user' });
        }
        targetCredentialId = passkeys[0].credentialId;
      }

      // Get current passkey
      const passkey = await storage.getUserPasskeyByCredentialId(targetCredentialId);
      if (!passkey) {
        return res.status(404).json({ error: 'Passkey not found' });
      }

      // Call orchestrator to reconcile wallet state
      const orchestratorResult = await walletOrchestrator.createOrReuseWallet({
        userId,
        credentialId: targetCredentialId,
        publicKey: passkey.publicKey,
        rpId: process.env.PASSKEY_RP_ID || 'localhost',
        origin: process.env.PASSKEY_ORIGIN || 'http://localhost:3000',
      });

      res.json({
        success: true,
        wallet: {
          state: orchestratorResult.walletState,
          contractId: orchestratorResult.contractId,
          version: orchestratorResult.walletVersion,
          codeHash: orchestratorResult.codeHash,
          lastVerifiedAt: orchestratorResult.lastVerifiedAt,
        },
        reconciledAt: new Date(),
      });
    } catch (error) {
      console.error('Error reconciling wallet:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Verify wallet health (optional endpoint)
  opsRouter.post('/passkey/verify', async (req, res) => {
    try {
      const { userId, credentialId } = req.body as { userId?: string; credentialId?: string };

      if (!userId && !credentialId) {
        return res.status(400).json({ error: 'userId or credentialId is required' });
      }

      // Find user if only credentialId provided
      let targetUserId = userId;
      if (!targetUserId && credentialId) {
        const passkey = await storage.getUserPasskeyByCredentialId(credentialId);
        if (!passkey) {
          return res.status(404).json({ error: 'Passkey not found' });
        }
        targetUserId = passkey.userId;
      }

      if (!targetUserId) {
        return res.status(400).json({ error: 'Unable to determine user ID' });
      }

      // Get current passkey
      const passkeys = await storage.getUserPasskeysByUserId(targetUserId);
      if (passkeys.length === 0) {
        return res.status(404).json({ error: 'No passkeys found for user' });
      }

      const passkey = passkeys[0];

      // Call orchestrator to get current wallet state
      const orchestratorResult = await walletOrchestrator.createOrReuseWallet({
        userId: targetUserId,
        credentialId: passkey.credentialId,
        publicKey: passkey.publicKey,
        rpId: process.env.PASSKEY_RP_ID || 'localhost',
        origin: process.env.PASSKEY_ORIGIN || 'http://localhost:3000',
      });

      res.json({
        success: true,
        verified: orchestratorResult.walletState === 'ready',
        wallet: {
          state: orchestratorResult.walletState,
          contractId: orchestratorResult.contractId,
          version: orchestratorResult.walletVersion,
          codeHash: orchestratorResult.codeHash,
          lastVerifiedAt: orchestratorResult.lastVerifiedAt,
        },
        verifiedAt: new Date(),
      });
    } catch (error) {
      console.error('Error verifying wallet:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.use('/ops', opsRouter);

  // Wallet status endpoint
  app.get('/api/passkey/wallet-status', async (req, res) => {
    try {
      const { userId, credentialId } = req.query as { userId?: string; credentialId?: string };

      if (!userId && !credentialId) {
        return res.status(400).json({ error: 'userId or credentialId is required' });
      }

      let targetUserId = userId;

      // If only credentialId is provided, find the associated user
      if (!userId && credentialId) {
        const passkey = await storage.getUserPasskeyByCredentialId(credentialId);
        if (!passkey) {
          return res.status(404).json({ error: 'Passkey not found' });
        }
        targetUserId = passkey.userId;
      }

      // Call orchestrator to get wallet status
      const orchestratorResult = await walletOrchestrator.createOrReuseWallet({
        userId: targetUserId!,
        credentialId: credentialId || 'dummy', // This will be resolved from passkey if needed
        publicKey: 'dummy', // This will be resolved from passkey if needed
        rpId: process.env.PASSKEY_RP_ID || 'localhost',
        origin: process.env.PASSKEY_ORIGIN || 'http://localhost:3000',
      });

      res.json({
        contractId: orchestratorResult.contractId,
        state: orchestratorResult.walletState,
        version: orchestratorResult.walletVersion,
        codeHash: orchestratorResult.codeHash,
        lastVerifiedAt: orchestratorResult.lastVerifiedAt,
        // Note: Client should only poll when state is 'pending'
      });
    } catch (error) {
      console.error('Error getting wallet status:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Get participant info
  app.get('/api/participant/:id', async (req, res) => {
    try {
      const participant = await storage.getParticipant(req.params.id);
      if (!participant) {
        return res.status(404).json({ error: 'Participant not found' });
      }

      res.json(participant);
    } catch (error) {
      console.error('Error getting participant:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  const httpServer = createServer(app);

  return httpServer;
}
