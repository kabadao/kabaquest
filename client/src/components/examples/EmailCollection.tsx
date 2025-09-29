import EmailCollection from '../EmailCollection';

export default function EmailCollectionExample() {
  const handleEmailSubmit = (email: string) => {
    console.log('Email submitted:', email);
  };

  return (
    <div className="p-8 bg-background min-h-screen flex items-center justify-center">
      <EmailCollection participantId="demo-participant" onEmailSubmit={handleEmailSubmit} />
    </div>
  );
}