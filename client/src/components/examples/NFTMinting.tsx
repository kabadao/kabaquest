import NFTMinting from '../NFTMinting';

export default function NFTMintingExample() {
  const handleMintComplete = (tokenId: string) => {
    console.log('NFT minted with token ID:', tokenId);
  };

  return (
    <div className="p-8 bg-background min-h-screen flex items-center justify-center">
      <NFTMinting 
        walletAddress="0x742d35Cc6645C649DbC3C3d1C8C6E57F7D9CabE2"
        participantId="participant-demo"
        email="user@example.com"
        onMintComplete={handleMintComplete}
        eventId="ee93ba4e-2f2e-425c-8196-10361d54e220"
        metadataCid="bafybeigdyrzt5bprxhknsqn27gnwyerkd47lefel55pmtltkrq3w5uqw4e"
        metadataSha256="demo-metadata-sha256"
        contractId="CBAY6FCUM5FYSYLXOL7WV7AFNQ27NLA75IBVZ42SSVFZ4FGI22EOFQFX"
      />
    </div>
  );
}
