import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Copy, Download, Share2, Check } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "react-i18next";
import QRCode from "qrcode";

interface QRCodeGeneratorProps {
  walletAddress: string;
  onQRGenerated: () => void;
}

export default function QRCodeGenerator({
  walletAddress,
  onQRGenerated,
}: QRCodeGeneratorProps) {
  const { t } = useTranslation();
  const [qrCodeUrl, setQrCodeUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    generateQRCode();
    // Don't auto-call onQRGenerated, let user click button
  }, [walletAddress]);

  const generateQRCode = async () => {
    try {
      if (canvasRef.current) {
        await QRCode.toCanvas(canvasRef.current, walletAddress, {
          width: 200,
          margin: 2,
          color: {
            dark: "#8B4513", // Coffee brown
            light: "#FAFAFA", // Off-white
          },
        });

        // Convert canvas to data URL for download
        const dataUrl = canvasRef.current.toDataURL();
        setQrCodeUrl(dataUrl);
      }
    } catch (error) {
      console.error("Error generating QR code:", error);
    }
  };

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(walletAddress);
      setCopied(true);
      toast({
        title: "Address Copied!",
        description: "Wallet address copied to clipboard",
      });
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error("Failed to copy:", error);
      toast({
        title: "Copy Failed",
        description: "Please select and copy the address manually",
        variant: "destructive",
      });
    }
  };

  const downloadQRCode = () => {
    if (qrCodeUrl) {
      const link = document.createElement("a");
      link.download = "kabadao-wallet-qr.png";
      link.href = qrCodeUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast({
        title: "QR Code Downloaded!",
        description: "Your wallet QR code has been saved",
      });
    }
  };

  const shareQRCode = async () => {
    if (navigator.share && qrCodeUrl) {
      try {
        // Convert data URL to blob for sharing
        const response = await fetch(qrCodeUrl);
        const blob = await response.blob();
        const file = new File([blob], "kabadao-wallet-qr.png", {
          type: "image/png",
        });

        await navigator.share({
          title: "KabaDAO Wallet QR Code",
          text: "My KabaDAO Quest wallet address",
          files: [file],
        });
      } catch (error) {
        console.error("Error sharing:", error);
        // Fallback to copying address
        copyToClipboard();
      }
    } else {
      // Fallback to copying address
      copyToClipboard();
    }
  };

  const shortenAddress = (address: string) => {
    return `${address.slice(0, 8)}...${address.slice(-6)}`;
  };

  return (
    <Card className="w-full max-w-md mx-auto">
      <CardHeader className="text-center">
        <CardTitle className="text-xl font-bold">{t("qr.title")}</CardTitle>
        <CardDescription>{t("qr.description")}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* QR Code Display */}
        <div className="flex justify-center">
          <div className="bg-secondary p-4 rounded-2xl border border-border">
            <canvas
              ref={canvasRef}
              className="block"
              data-testid="qr-code-canvas"
            />
          </div>
        </div>

        {/* Wallet Address */}
        <div className="space-y-3">
          <div className="text-center">
            <p className="text-sm text-muted-foreground mb-2">
              {t("qr.walletAddress")}
            </p>
            <Badge
              variant="outline"
              className="font-mono text-xs px-3 py-1 cursor-pointer hover-elevate"
              onClick={copyToClipboard}
              data-testid="text-wallet-address"
            >
              {shortenAddress(walletAddress)}
            </Badge>
          </div>

          <div className="text-xs text-muted-foreground text-center">
            <p>{t("qr.clickToCopy")}</p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-3 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={copyToClipboard}
            data-testid="button-copy-address"
            className="flex-col h-auto py-3"
          >
            {copied ? (
              <Check className="w-4 h-4 mb-1" />
            ) : (
              <Copy className="w-4 h-4 mb-1" />
            )}
            <span className="text-xs">{t("qr.buttons.copy")}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={downloadQRCode}
            data-testid="button-download-qr"
            className="flex-col h-auto py-3"
          >
            <Download className="w-4 h-4 mb-1" />
            <span className="text-xs">{t("qr.buttons.download")}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={shareQRCode}
            data-testid="button-share-qr"
            className="flex-col h-auto py-3"
          >
            <Share2 className="w-4 h-4 mb-1" />
            <span className="text-xs">{t("qr.buttons.share")}</span>
          </Button>
        </div>

        <div className="text-xs text-muted-foreground text-center space-y-1">
          <p>{t("qr.privacy1")}</p>
          <p>{t("qr.privacy2")}</p>
        </div>

        <Button
          onClick={onQRGenerated}
          className="w-full text-lg py-6"
          data-testid="button-next-quest"
        >
          {t("common.nextQuest")}
        </Button>
      </CardContent>
    </Card>
  );
}
