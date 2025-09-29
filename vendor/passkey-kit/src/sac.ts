import { Client as SacClient } from 'sac-sdk'
import { PasskeyBase } from "./base"
import type { Server } from '@stellar/stellar-sdk/minimal/rpc'

type SacClientOptions = {
    networkPassphrase: string
    rpcUrl: string
    signerPublicKey?: string
}

export class SACClient extends PasskeyBase {
    declare rpc: Server
    declare rpcUrl: string

    public readonly networkPassphrase: string
    public readonly signerPublicKey?: string

    constructor(options: SacClientOptions) {
        const { networkPassphrase, rpcUrl, signerPublicKey } = options

        super(rpcUrl)

        this.networkPassphrase = networkPassphrase
        this.signerPublicKey = signerPublicKey
    }

    public getSACClient(SACContractId: string) {
        return new SacClient({
            contractId: SACContractId,
            networkPassphrase: this.networkPassphrase,
            rpcUrl: this.rpcUrl,
            publicKey: this.signerPublicKey,
            allowHttp: this.rpcUrl?.startsWith('http://') ?? false,
        })
    }
}
