import QuestProgress, { Quest } from '../QuestProgress';

const mockQuests: Quest[] = [
  {
    id: 1,
    title: "Create Your Wallet",
    description: "Set up secure passkey authentication",
    status: "completed"
  },
  {
    id: 2,
    title: "Verify Email",
    description: "Enter your email for updates",
    status: "completed"
  },
  {
    id: 3,
    title: "Mint Your NFT",
    description: "Create participation proof",
    status: "in-progress"
  },
  {
    id: 4,
    title: "Generate QR Code",
    description: "Share your wallet address",
    status: "available"
  },
  {
    id: 5,
    title: "Send Tokens",
    description: "Complete a transaction and claim prize",
    status: "locked"
  }
];

export default function QuestProgressExample() {
  const handleQuestSelect = (questId: number) => {
    console.log(`Quest ${questId} selected`);
  };

  return (
    <QuestProgress 
      quests={mockQuests}
      currentQuestId={3}
      onQuestSelect={handleQuestSelect}
    />
  );
}