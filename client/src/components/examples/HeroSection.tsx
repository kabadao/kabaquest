import HeroSection from '../HeroSection';

export default function HeroSectionExample() {
  const handleStartQuest = () => {
    console.log('Starting quest adventure!');
  };

  return (
    <HeroSection onStartQuest={handleStartQuest} />
  );
}