import TokenSending from '../TokenSending';

export default function TokenSendingExample() {
  const handleTransactionComplete = (txHash: string | null) => {
    console.log('Transaction completed with hash:', txHash);
  };

  return (
    <div className="p-8 bg-background min-h-screen flex items-center justify-center">
      <TokenSending 
        walletAddress="0x742d35Cc6645C649DbC3C3d1C8C6E57F7D9CabE2"
        onTransactionComplete={handleTransactionComplete}
      />
    </div>
  );
}
