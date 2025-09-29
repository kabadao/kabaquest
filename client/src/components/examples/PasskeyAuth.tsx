import PasskeyAuth from '../PasskeyAuth';

export default function PasskeyAuthExample() {
  const handleAuthComplete = (participantData: { id: string; walletAddress: string; questProgress: any }) => {
    console.log('Authentication completed! Wallet address:', participantData.walletAddress);
  };

  return (
    <div className="p-8 bg-background min-h-screen flex items-center justify-center">
      <PasskeyAuth onAuthComplete={handleAuthComplete} />
    </div>
  );
}