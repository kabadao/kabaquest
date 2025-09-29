import QRCodeGenerator from '../QRCodeGenerator';

export default function QRCodeGeneratorExample() {
  const handleQRGenerated = () => {
    console.log('QR code generated successfully');
  };

  return (
    <div className="p-8 bg-background min-h-screen flex items-center justify-center">
      <QRCodeGenerator 
        walletAddress="0x742d35Cc6645C649DbC3C3d1C8C6E57F7D9CabE2"
        onQRGenerated={handleQRGenerated}
      />
    </div>
  );
}