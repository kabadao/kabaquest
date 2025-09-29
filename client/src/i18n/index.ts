import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// Translation resources
const resources = {
  hi: {
    translation: {
      // Hero Section
      hero: {
        title: "SCAJ2025",
        subtitle: "क्वेस्ट शुरू करें",
        description: "कॉफी चखें और भविष्य का शानदार अनुभव प्राप्त करें।",
        stats: {
          adventurers: "साहसी",
          prizesWon: "जीते गए पुरस्कार",
          userRating: "उपयोगकर्ता रेटिंग"
        },
        startButton: "एडवेंचर शुरू करें",
        features: ""
      },
      
      // Quest Progress
      quests: {
        title: "आज की क्वेस्ट",
        quest1: {
          title: "वॉलेट बनाएं",
          description: "सुरक्षित पासकी प्रमाणीकरण सेट करें"
        },
        quest2: {
          title: "ईमेल पंजीकरण",
          description: "ईमेल पता दर्ज करें"
        },
        quest3: {
          title: "NFT प्राप्त करें",
          description: "KabaDAO बूथ आने का प्रमाण प्राप्त करें"
        },
        quest4: {
          title: "कॉफी चखें",
          description: "कॉफी चखें और कॉफी के दानों को KAS के साथ बदलें"
        },
        quest5: {
          title: "QR कोड जेनरेट करें",
          description: "वॉलेट पता साझा करें"
        },
        quest6: {
          title: "टोकन भेजें",
          description: "टोकन भेजकर स्टिकर प्राप्त करें"
        }
      },
      
      // Passkey Authentication
      passkey: {
        title: "KabaDAO क्वेस्ट में आपका स्वागत है!",
        description: "केवल अपनी फिंगरप्रिंट या फेस ID से अपना सुरक्षित वॉलेट बनाएं",
        secure: "सुरक्षित",
        fast: "तेज़",
        easy: "आसान",
        emailLabel: "ईमेल पता",
        emailPlaceholder: "your@email.com",
        emailRequired: "ईमेल पता आवश्यक है",
        createWallet: "पासकी से वॉलेट बनाएं",
        authenticating: "प्रमाणीकरण हो रहा है...",
        biometricPrompt: "कृपया अपना बायोमेट्रिक प्रमाणीकरण उपयोग करें",
        walletCreated: "वॉलेट बनाया गया!",
        walletReady: "आपका सुरक्षित ब्लॉकचेन वॉलेट तैयार है",
        securityNote: "आपकी निजी कुंजियां आपके डिवाइस पर सुरक्षित रूप से संग्रहीत हैं",
        noPasswords: "पासवर्ड की ज़रूरत नहीं • सीड फ्रेज़ याद रखने की ज़रूरत नहीं"
      },
      
      // Email Collection
      email: {
        title: "ईमेल पता पंजीकरण",
        description: "भविष्य की सूचनाएं प्राप्त करने के लिए ईमेल पता पंजीकृत करें",
        placeholder: "your@email.com",
        button: "क्वेस्ट जारी रखें",
        verified: "ईमेल सत्यापित!",
        verifiedDesc: "KabaDAO से सूचनाएं भेजी जाएंगी",
        privacy1: "",
        privacy2: ""
      },
      
      // NFT Minting
      nft: {
        title: "अपना क्वेस्ट NFT मिंट करें",
        description: "KabaDAO ब्लॉकचेन एडवेंचर में अपनी भागीदारी का प्रमाण बनाएं",
        wallet: "वॉलेट",
        network: "नेटवर्क",
        features: {
          title: "NFT विशेषताएं:",
          item1: "• अनूठा भागीदारी प्रमाणपत्र",
          item2: "• स्थायी ब्लॉकचेन रिकॉर्ड",
          item3: "• स्थानांतरणीय डिजिटल संपत्ति",
          item4: "• क्वेस्ट पूर्णता प्रमाण"
        },
        button: "अपना NFT मिंट करें",
        minting: "मिंटिंग प्रगति में...",
        mintingDesc: "ब्लॉकचेन पर आपका अनूठा NFT बनाया जा रहा है",
        complete: "NFT सफलतापूर्वक मिंट किया गया!",
        tokenId: "टोकन ID",
        completeDesc: "आपकी क्वेस्ट भागीदारी अब हमेशा के लिए रिकॉर्ड हो गई है!",
        gasCovered: "गैस फीस KabaDAO द्वारा कवर की गई",
        walletNotice: ""
      },
      
      // QR Code Generator  
      qr: {
        title: "वॉलेट QR कोड",
        description: "इस QR कोड को स्टाफ को दिखाएं",
        walletAddress: "वॉलेट पता",
        clickToCopy: "पता कॉपी करने के लिए क्लिक करें • टोकन भेजने के लिए QR स्कैन करें",
        buttons: {
          copy: "कॉपी करें",
          download: "डाउनलोड करें",
          share: "साझा करें"
        },
        copied: "पता कॉपी किया गया!",
        copiedDesc: "वॉलेट पता क्लिपबोर्ड में कॉपी किया गया",
        downloaded: "QR कोड डाउनलोड किया गया!",
        downloadedDesc: "आपका वॉलेट QR कोड सेव किया गया",
        privacy1: "कोई भी इस QR कोड को स्कैन करके आपको टोकन भेज सकता है",
        privacy2: "अपना QR कोड सुरक्षित रखें और केवल विश्वसनीय संपर्कों के साथ साझा करें"
      },
      
      // Token Sending
      tokens: {
        title: "टोकन भेजें",
        description: "एडमिन वॉलेट में टोकन भेजकर अंतिम क्वेस्ट पूरी करें",
        balance: "बैलेंस",
        from: "भेजने वाला",
        recipient: "प्राप्तकर्ता पता",
        amount: "राशि",
        button: "टोकन भेजें",
        sending: "भेजा जा रहा है...",
        sendingDesc: "वॉलेट में पुष्टि करें",
        confirming: "ब्लॉकचेन में पुष्टि हो रही है...",
        confirmingDesc: "कृपया प्रतीक्षा करें",
        complete: "लेनदेन पूर्ण!",
        congratulations: "बधाई हो!",
        completeDesc: "टोकन सफलतापूर्वक भेजे गए",
        prizeDesc: "सभी क्वेस्ट पूर्ण कर विशेष पुरस्कार प्राप्त किया!",
        prizeUnlocked: "पुरस्कार अनलॉक!",
        prizeInstructions: "पुरस्कार विवरण के लिए स्टाफ से संपर्क करें",
        transactionHash: "लेनदेन हैश",
        amountSent: "भेजी गई राशि",
        privacy1: "इस लेनदेन को पूरा करके क्वेस्ट समाप्त करें",
        privacy2: "!"
      },
      
      // Coffee Tasting
      coffee: {
        title: "कॉफी चखना",
        description: "कॉफी चखें और टोकन प्राप्त करें",
        wallet: "वॉलेट",
        selectCoffee: "कॉफी चुनें",
        preparing: "कॉफी तैयार हो रही है...",
        preparingDesc: "विशेष ब्लेंड तैयार किया जा रहा है",
        rateExperience: "अनुभव का मूल्यांकन करें",
        rateExperienceDesc: "कॉफी कैसी लगी? 1-5 स्टार दें",
        ratingRequired: "रेटिंग आवश्यक",
        ratingRequiredDesc: "कॉफी को रेट करें",
        excellentRating: "बेहतरीन!! टोकन प्राप्त करें",
        goodRating: "अच्छी रेटिंग! टोकन प्राप्त करें",
        thankYouRating: "धन्यवाद! आपकी प्रतिक्रिया मूल्यवान है",
        submitAndClaim: "भेजें और टोकन प्राप्त करें",
        tastingComplete: "चखना पूर्ण!",
        tokensEarned: "टोकन प्राप्त करें",
        thanksForTasting: "चखने के लिए धन्यवाद!"
      },
      
      // Common
      common: {
        back: "ओवरव्यू पर वापस",
        questProgress: "क्वेस्ट {current} / {total}",
        complete: "क्वेस्ट पूर्ण!",
        completeDesc: "बधाई हो! KabaDAO के 6 क्वेस्ट सफलतापूर्वक पूर्ण किए।",
        startNew: "नया एडवेंचर शुरू करें",
        nextQuest: "अगली क्वेस्ट",
        errors: {
          invalidEmail: "अमान्य ईमेल",
          invalidEmailDesc: "कृपया एक वैध ईमेल पता दर्ज करें",
          missingInfo: "जानकारी गुम",
          missingInfoDesc: "कृपया प्राप्तकर्ता पता और राशि दर्ज करें",
          invalidAmount: "अमान्य राशि",
          invalidAmountDesc: "राशि 0 और {max} {symbol} के बीच होनी चाहिए",
          transactionFailed: "लेनदेन असफल",
          transactionFailedDesc: "कृपया पुनः प्रयास करें",
          copyFailed: "कॉपी असफल",
          copyFailedDesc: "कृपया पता मैन्युअल रूप से चुनें और कॉपी करें"
        }
      }
    }
  },
  ja: {
    translation: {
      // Hero Section
      hero: {
        title: "SCAJ2025",
        subtitle: "クエストを始めよう",
        description: "コーヒーを試飲し、素晴らしい未来の体験を得ましょう。",
        stats: {
          adventurers: "冒険者",
          prizesWon: "獲得賞品",
          userRating: "ユーザー評価"
        },
        startButton: "冒険を始める",
        features: ""
      },
      
      // Quest Progress
      quests: {
        title: "本日のクエスト",
        quest1: {
          title: "ウォレットを作成",
          description: "安全なパスキー認証を設定"
        },
        quest2: {
          title: "メール登録",
          description: "メールアドレス入力"
        },
        quest3: {
          title: "NFTを取得",
          description: "カバDAOブースへの来場証明を取得"
        },
        quest4: {
          title: "コーヒー試飲",
          description: "コーヒーを試飲してコーヒカスとKASを交換"
        },
        quest5: {
          title: "QRコード生成",
          description: "ウォレットアドレスを共有"
        },
        quest6: {
          title: "トークン送信",
          description: "トークンを送ってステッカーを獲得"
        }
      },
      
      // Passkey Authentication
      passkey: {
        title: "KabaDAOクエストへようこそ！",
        description: "指紋や顔認証でセキュアなウォレットを作成",
        secure: "安全",
        fast: "高速",
        easy: "簡単",
        emailLabel: "メールアドレス",
        emailPlaceholder: "your@email.com",
        emailRequired: "メールアドレスが必要です",
        createWallet: "パスキーでウォレット作成",
        authenticating: "認証中...",
        biometricPrompt: "生体認証を使用してください",
        walletCreated: "ウォレット作成完了！",
        walletReady: "セキュアなブロックチェーンウォレットの準備が整いました",
        securityNote: "秘密鍵はお使いのデバイスに安全に保存されます",
        noPasswords: "パスワード不要 • シードフレーズを覚える必要なし"
      },
      
      // Email Collection
      email: {
        title: "メールアドレスの登録",
        description: "メールアドレスを登録して今後のお知らせを受け取ります",
        placeholder: "your@email.com",
        button: "クエストを続ける",
        verified: "メール認証完了！",
        verifiedDesc: "カバDAOからのお知らせをお送りします",
        privacy1: "",
        privacy2: ""
      },
      
      // NFT Minting
      nft: {
        title: "クエストNFTをミント",
        description: "KabaDAOブロックチェーンアドベンチャーへの参加証明を作成",
        wallet: "ウォレット",
        network: "ネットワーク",
        features: {
          title: "NFTの特徴:",
          item1: "• ユニークな参加証明書",
          item2: "• 永続的なブロックチェーン記録",
          item3: "• 譲渡可能なデジタル資産",
          item4: "• クエスト完了証明"
        },
        button: "NFTをミント",
        minting: "ミント中...",
        mintingDesc: "ブロックチェーン上でユニークなNFTを作成中",
        complete: "NFTミント成功！",
        tokenId: "トークンID",
        completeDesc: "あなたのクエスト参加が永続的に記録されました！",
        gasCovered: "ガス料金はKabaDAOが負担",
        walletNotice: ""
      },
      
      // Coffee Tasting
      coffee: {
        title: "コーヒー試飲",
        description: "コーヒーを味わってトークンを獲得しよう",
        wallet: "ウォレット",
        selectCoffee: "コーヒーを選んでください",
        preparing: "コーヒーを準備中...",
        preparingDesc: "特別なブレンドを準備しています",
        rateExperience: "体験を評価してください",
        rateExperienceDesc: "コーヒーはいかがでしたか？1-5つ星で評価してください",
        ratingRequired: "評価が必要です",
        ratingRequiredDesc: "コーヒーを評価してください",
        excellentRating: "素晴らしい！！トークンを獲得しよう",
        goodRating: "良い評価！トークンを獲得しよう",
        thankYouRating: "ありがとうございます！フィードバックは貴重です",
        submitAndClaim: "送信してトークンを獲得",
        tastingComplete: "試飲完了！",
        tokensEarned: "トークンを獲得しよう",
        thanksForTasting: "試飲していただきありがとうございます！"
      },
      
      // QR Code Generator  
      qr: {
        title: "ウォレットQRコード",
        description: "このQRコードをスタッフに見せてください",
        walletAddress: "ウォレットアドレス",
        clickToCopy: "アドレスをクリックしてコピー • QRをスキャンしてトークン送信",
        buttons: {
          copy: "コピー",
          download: "ダウンロード",
          share: "共有"
        },
        copied: "アドレスコピー完了！",
        copiedDesc: "ウォレットアドレスがクリップボードにコピーされました",
        downloaded: "QRコードダウンロード完了！",
        downloadedDesc: "ウォレットQRコードが保存されました",
        privacy1: "誰でもこのQRコードをスキャンしてトークンを送信できます",
        privacy2: "QRコードを安全に保管し、信頼できる連絡先とのみ共有してください"
      },
      
      // Token Sending
      tokens: {
        title: "トークン送信",
        description: "管理者ウォレットにトークンを送信して最後のクエストを完了",
        balance: "残高",
        from: "送信者",
        recipient: "受信者アドレス",
        amount: "金額",
        button: "トークン送信",
        sending: "送信中...",
        sendingDesc: "ウォレットで確認してください",
        confirming: "ブロックチェーンで確認中...",
        confirmingDesc: "しばらくお待ちください",
        complete: "取引完了！",
        congratulations: "おめでとうございます！",
        completeDesc: "トークンが正常に送信されました",
        prizeDesc: "すべてのクエストを完了し、特別な賞品を獲得しました！",
        prizeUnlocked: "賞品解放！",
        prizeInstructions: "賞品引き換えの詳細はスタッフに確認してください",
        transactionHash: "取引ハッシュ",
        amountSent: "送信金額",
        privacy1: "この取引を完了してクエストを終了",
        privacy2: "！"
      },
      
      // Common
      common: {
        back: "概要に戻る",
        questProgress: "クエスト {current} / {total}",
        complete: "クエスト完了！",
        completeDesc: "おめでとうございます！カバDAOの6つのクエストをすべて正常に完了しました。",
        startNew: "新しい冒険を始める",
        nextQuest: "次のクエスト",
        errors: {
          invalidEmail: "無効なメール",
          invalidEmailDesc: "有効なメールアドレスを入力してください",
          missingInfo: "情報不足",
          missingInfoDesc: "受信者アドレスと金額を入力してください",
          invalidAmount: "無効な金額",
          invalidAmountDesc: "金額は0から{max} {symbol}の間で入力してください",
          transactionFailed: "取引失敗",
          transactionFailedDesc: "もう一度お試しください",
          copyFailed: "コピー失敗",
          copyFailedDesc: "アドレスを手動で選択してコピーしてください"
        }
      }
    }
  },
  en: {
    translation: {
      // Hero Section
      hero: {
        title: "SCAJ2025",
        subtitle: "Begin Your Quest",
        description: "Taste coffee and experience the wonderful future.",
        stats: {
          adventurers: "Adventurers",
          prizesWon: "Prizes Won",
          userRating: "User Rating"
        },
        startButton: "Start Your Adventure",
        features: ""
      },
      
      // Quest Progress
      quests: {
        title: "Today's Quests",
        quest1: {
          title: "Create Your Wallet",
          description: "Set up secure passkey authentication"
        },
        quest2: {
          title: "Email Registration",
          description: "Enter your email address"
        },
        quest3: {
          title: "Get NFT",
          description: "Get proof of visit to KabaDAO booth"
        },
        quest4: {
          title: "Coffee Tasting",
          description: "Taste coffee and exchange coffee grounds for KAS"
        },
        quest5: {
          title: "Generate QR Code",
          description: "Share your wallet address"
        },
        quest6: {
          title: "Send Tokens",
          description: "Send tokens and get stickers"
        }
      },
      
      // Passkey Authentication
      passkey: {
        title: "Welcome to KabaDAO Quest!",
        description: "Create your secure wallet with fingerprint or face ID",
        secure: "Secure",
        fast: "Fast",
        easy: "Easy",
        emailLabel: "Email Address",
        emailPlaceholder: "your@email.com",
        emailRequired: "Email address is required",
        createWallet: "Create Wallet with Passkey",
        authenticating: "Authenticating...",
        biometricPrompt: "Please use your biometric authentication",
        walletCreated: "Wallet Created!",
        walletReady: "Your secure blockchain wallet is ready",
        securityNote: "Your private keys are stored securely on your device",
        noPasswords: "No passwords needed • No seed phrases to remember"
      },
      
      // Email Collection
      email: {
        title: "Email Address Registration",
        description: "Register your email address to receive future notifications",
        placeholder: "your@email.com",
        button: "Continue Quest",
        verified: "Email Verified!",
        verifiedDesc: "We'll send you notifications from KabaDAO",
        privacy1: "",
        privacy2: ""
      },
      
      // NFT Minting
      nft: {
        title: "Mint Your Quest NFT",
        description: "Create proof of your participation in the KabaDAO blockchain adventure",
        wallet: "Wallet",
        network: "Network",
        features: {
          title: "NFT Features:",
          item1: "• Unique participation certificate",
          item2: "• Permanent blockchain record",
          item3: "• Transferable digital asset",
          item4: "• Quest completion proof"
        },
        button: "Mint Your NFT",
        minting: "Minting in Progress...",
        mintingDesc: "Creating your unique NFT on the blockchain",
        complete: "NFT Minted Successfully!",
        tokenId: "Token ID",
        completeDesc: "Your quest participation is now recorded forever!",
        gasCovered: "Gas fees covered by KabaDAO",
        walletNotice: ""
      },
      
      // Coffee Tasting
      coffee: {
        title: "Coffee Tasting",
        description: "Taste coffee and earn tokens",
        wallet: "Wallet",
        selectCoffee: "Select Your Coffee",
        preparing: "Preparing Coffee...",
        preparingDesc: "Your special blend is being prepared",
        rateExperience: "Rate Your Experience",
        rateExperienceDesc: "How was the coffee? Rate it 1-5 stars",
        ratingRequired: "Rating Required",
        ratingRequiredDesc: "Please rate the coffee",
        excellentRating: "Excellent!! Get tokens",
        goodRating: "Good rating! Get tokens",
        thankYouRating: "Thank you! Your feedback is valuable",
        submitAndClaim: "Submit and Get Tokens",
        tastingComplete: "Tasting Complete!",
        tokensEarned: "Get tokens",
        thanksForTasting: "Thanks for tasting!"
      },
      
      // QR Code Generator
      qr: {
        title: "Your Wallet QR Code",
        description: "Show this QR code to staff",
        walletAddress: "Wallet Address",
        clickToCopy: "Click address to copy • Scan QR to send tokens",
        buttons: {
          copy: "Copy",
          download: "Download",
          share: "Share"
        },
        copied: "Address Copied!",
        copiedDesc: "Wallet address copied to clipboard",
        downloaded: "QR Code Downloaded!",
        downloadedDesc: "Your wallet QR code has been saved",
        privacy1: "Anyone can scan this QR code to send you tokens",
        privacy2: "Keep your QR code safe and share only with trusted contacts"
      },
      
      // Token Sending
      tokens: {
        title: "Send Tokens",
        description: "Complete your final quest by sending tokens to admin wallet",
        balance: "Your Balance",
        from: "From",
        recipient: "Recipient Address",
        amount: "Amount",
        button: "Send Tokens",
        sending: "Sending...",
        sendingDesc: "Please confirm in your wallet",
        confirming: "Confirming on Blockchain...",
        confirmingDesc: "Please wait",
        complete: "Transaction Complete!",
        congratulations: "Congratulations!",
        completeDesc: "Your tokens have been sent successfully",
        prizeDesc: "You've completed all quests and earned a special prize!",
        prizeUnlocked: "Prize Unlocked!",
        prizeInstructions: "Check with staff for prize redemption details",
        transactionHash: "Transaction Hash",
        amountSent: "Amount Sent",
        privacy1: "Complete this transaction to finish your quest",
        privacy2: "!"
      },
      
      // Common
      common: {
        back: "Back to Overview",
        questProgress: "Quest {current} of {total}",
        complete: "Quest Complete!",
        completeDesc: "Congratulations! You've successfully completed all 6 quests in KabaDAO.",
        startNew: "Start New Adventure",
        nextQuest: "Next Quest",
        errors: {
          invalidEmail: "Invalid Email",
          invalidEmailDesc: "Please enter a valid email address",
          missingInfo: "Missing Information",
          missingInfoDesc: "Please enter recipient address and amount",
          invalidAmount: "Invalid Amount",
          invalidAmountDesc: "Amount must be between 0 and {max} {symbol}",
          transactionFailed: "Transaction Failed",
          transactionFailedDesc: "Please try again",
          copyFailed: "Copy Failed",
          copyFailedDesc: "Please select and copy the address manually"
        }
      }
    }
  }
};

const tokenReturnResources = {
  hi: {
    tokenReturn: {
      title: "Return your KAS tokens",
      subtitle: "Review your balance and send tokens back to the organizers.",
      successTitle: "Tokens returned successfully",
      errorTitle: "Failed to submit transfer",
      errors: {
        unknown: "Something went wrong. Please try again.",
        auth_required: "Please sign in with your passkey.",
        participant_not_found: "Participant could not be found.",
        participant_wallet_missing: "Wallet is not registered yet.",
        wallet_not_ready: "Wallet is still preparing. Try again soon.",
        invalid_request: "The request payload is invalid.",
        invalid_amount: "Enter a valid amount.",
        amount_below_minimum: "Amount must be at least the minimum return.",
        balance_unavailable: "Unable to load balance. Please retry.",
        transfer_failed: "The transfer failed. Please try again.",
        history_unavailable: "Unable to load history. Please retry.",
        rpc_unavailable: "Network is currently unavailable.",
        launchtube_unavailable: "Service temporarily unavailable. Please try again soon.",
        launchtube_timeout: "The request timed out. Please retry.",
        submission_failed: "The network rejected the transfer. Please verify the status and try again.",
        signed_invocation_invalid: "The passkey signature could not be verified. Please reauthenticate and try again.",
        signed_invocation_expired: "The passkey signature expired. Please sign again and resubmit."
      },
      requireSessionTitle: "Passkey session required",
      requireSessionDescription: "Complete the earlier quests to unlock token return.",
      prizeTitle: "Congratulations!",
      prizeDescription: "You've unlocked a surprise reward.",
      completeTitle: "Return complete!",
      completeDescription: "Your KAS tokens were returned successfully.",
      txHashLabel: "Transaction hash",
      amountSentLabel: "Amount",
      sendAnother: "Send again",
      balanceErrorTitle: "Unable to load balance",
      balanceErrorDescription: "Check your connection and try again.",
      balanceLabel: "Your balance",
      minimumLabel: "Minimum return",
      adminAddressLabel: "Destination",
      lastReturnLabel: "Last return",
      amountInputLabel: "Amount to return",
      amountHelp: "Enter up to 7 decimal places.",
      errorInsufficientBalance: "Amount exceeds your available balance.",
      errorBelowMinimum: "Amount must be at least the minimum return.",
      memoLabel: "Memo (optional)",
      memoPlaceholder: "Thanks for the quest!",
      sponsorAddressMissing: "Sponsor configuration is missing. Please refresh and contact support if it continues.",
      errorInvalidAmount: "Enter a valid amount",
      submittingLabel: "Submitting…",
      sendButton: "Send tokens",
      submittingDescription: "Review the passkey prompt if requested.",
      historyTitle: "Recent returns",
      historyEmpty: "No return transactions yet.",
      status: {
        pending: "Pending",
        confirmed: "Confirmed",
        failed: "Failed"
      }
    },
    adminDistribute: {
      noWalletTitle: "Wallet address missing",
      noWalletDescription: "Please go back to the scan screen and try again.",
      backToScan: "Back to scan",
      distributeTitle: "Distribute 30 KAS",
      distributeDescription: "Send rewards to participants after staff approval.",
      walletLabel: "Recipient",
      staffLabel: "Staff ID",
      errorPrefix: "Error",
      distributeButton: "Distribute 30 KAS",
      distributing: "Sending…",
      successMessage: "Distribution succeeded",
      nextParticipant: "Next participant",
      goToAdminHome: "Admin home",
      tabs: {
        faucet: "Faucet logs",
        return: "Return logs"
      },
      headings: {
        faucet: "Latest faucet logs",
        return: "Latest return logs"
      },
      refresh: "Refresh",
      fetchError: "Failed to fetch logs: {{message}}",
      loading: "Loading…",
      emptyFaucet: "No logs",
      emptyReturn: "No return history",
      txLabel: "tx",
      participantLabel: "participant",
      modeLabel: "Mode",
      ledgerLabel: "Ledger",
      rpcHashLabel: "Relay hash",
      errorCodeLabel: "Error code",
      rawResponseLabel: "Details",
      modes: {
        launchtube: "Launchtube",
        rpc: "RPC",
        cli: "CLI",
        mock: "Mock",
        unknown: "Unknown"
      }
    }
  },
  ja: {
    tokenReturn: {
      title: "KAS トークンを送信する",
      subtitle: "残高を確認し、主催者へトークンを送信しましょう。",
      successTitle: "トークンの送信に成功しました",
      errorTitle: "送信リクエストに失敗しました",
      errors: {
        unknown: "不明なエラーが発生しました。時間をおいて再試行してください。",
        auth_required: "パスキーで再度サインインしてください。",
        participant_not_found: "参加者情報が見つかりませんでした。",
        participant_wallet_missing: "ウォレットがまだ登録されていません。",
        wallet_not_ready: "ウォレットを準備中です。しばらく待ってからもう一度お試しください。",
        invalid_request: "送信内容が正しくありません。",
        invalid_amount: "正しい金額を入力してください。",
        amount_below_minimum: "最低返却額以上の金額を入力してください。",
        balance_unavailable: "残高を取得できませんでした。ネットワークを確認してください。",
        transfer_failed: "返却トランザクションを送信できませんでした。",
        history_unavailable: "履歴を取得できませんでした。",
        rpc_unavailable: "Soroban RPC に接続できません。",
        launchtube_unavailable: "署名サービスに接続できませんでした。しばらく待ってから再度お試しください。",
        launchtube_timeout: "署名サービスの応答がタイムアウトしました。もう一度お試しください。",
        submission_failed: "トランザクションが Soroban に拒否されました。状況を確認のうえ再度お試しください。",
        signed_invocation_invalid: "パスキー署名の検証に失敗しました。もう一度パスキー認証を行ってから送信してください。",
        signed_invocation_expired: "パスキー署名の有効期限が切れています。再度パスキー認証を行ってください。"
      },
      requireSessionTitle: "パスキーセッションが必要です",
      requireSessionDescription: "先にクエストを進めてパスキー認証を完了してください。",
      prizeTitle: "おめでとうございます！",
      prizeDescription: "サプライズ報酬を獲得しました。",
      completeTitle: "返却が完了しました",
      completeDescription: "KAS トークンを正常に返却しました。",
      txHashLabel: "トランザクションハッシュ",
      amountSentLabel: "送信額",
      sendAnother: "もう一度送信する",
      balanceErrorTitle: "残高を読み込めません",
      balanceErrorDescription: "接続を確認して再読み込みしてください。",
      balanceLabel: "あなたの残高",
      minimumLabel: "最低返却額",
      adminAddressLabel: "返却先",
      lastReturnLabel: "直近の返却",
      amountInputLabel: "返却する金額",
      amountHelp: "小数点以下 7 桁まで入力できます。",
      errorInsufficientBalance: "残高を超える金額は返却できません。",
      errorBelowMinimum: "最低返却額以上の金額を入力してください。",
      memoLabel: "メモ（任意）",
      memoPlaceholder: "クエストをありがとう！",
      sponsorAddressMissing: "スポンサーアカウントの設定が見つかりません。再読み込みし、解決しない場合はスタッフにお問い合わせください。",
      errorInvalidAmount: "有効な金額を入力してください。",
      submittingLabel: "送信中…",
      sendButton: "トークンを返却する",
      submittingDescription: "パスキーの確認が表示されたら承認してください。",
      historyTitle: "最近の返却履歴",
      historyEmpty: "返却履歴はまだありません。",
      status: {
        pending: "処理中",
        confirmed: "完了",
        failed: "失敗"
      }
    },
    adminDistribute: {
      noWalletTitle: "配布先ウォレットが指定されていません",
      noWalletDescription: "スキャン画面に戻ってウォレットを読み取ってください",
      backToScan: "スキャンに戻る",
      distributeTitle: "30 KAS 配布",
      distributeDescription: "スタッフ承認のもと参加者へ報酬を配布します",
      walletLabel: "配布先",
      staffLabel: "スタッフID",
      errorPrefix: "エラー",
      distributeButton: "30 KAS を配布する",
      distributing: "送信中…",
      successMessage: "配布に成功しました",
      nextParticipant: "次の参加者",
      goToAdminHome: "管理トップ",
      tabs: {
        faucet: "配布ログ",
        return: "返却ログ"
      },
      headings: {
        faucet: "最近の配布ログ",
        return: "最近の返却ログ"
      },
      refresh: "更新",
      fetchError: "ログの取得に失敗しました: {{message}}",
      loading: "読み込み中…",
      emptyFaucet: "ログなし",
      emptyReturn: "返却履歴がありません",
      txLabel: "tx",
      participantLabel: "参加者",
      modeLabel: "モード",
      ledgerLabel: "レジャー",
      rpcHashLabel: "リレーハッシュ",
      errorCodeLabel: "エラーコード",
      rawResponseLabel: "詳細",
      modes: {
        launchtube: "Launchtube",
        rpc: "RPC",
        cli: "CLI",
        mock: "モック",
        unknown: "不明"
      }
    }
  },
  en: {
    tokenReturn: {
      title: "Return your KAS tokens",
      subtitle: "Review your balance and send tokens back to the organizers.",
      successTitle: "Tokens returned successfully",
      errorTitle: "Failed to submit transfer",
      errors: {
        unknown: "Something went wrong. Please try again.",
        auth_required: "Please sign in with your passkey.",
        participant_not_found: "We couldn't find your participant record.",
        participant_wallet_missing: "Your wallet isn't registered yet.",
        wallet_not_ready: "Your wallet is still preparing. Try again shortly.",
        invalid_request: "The request payload was invalid.",
        invalid_amount: "Enter a valid amount.",
        amount_below_minimum: "Amount must be at least the minimum return.",
        balance_unavailable: "Unable to load your balance. Please retry.",
        transfer_failed: "We couldn't submit the transfer. Please try again.",
        history_unavailable: "Unable to load return history.",
        rpc_unavailable: "The Soroban RPC is unavailable right now.",
        launchtube_unavailable: "Signature relay is unavailable right now. Please try again shortly.",
        launchtube_timeout: "Signature relay timed out. Please retry.",
        submission_failed: "Soroban rejected the transfer. Please review the status and try again.",
        signed_invocation_invalid: "The passkey signature could not be verified. Please reauthenticate and try again.",
        signed_invocation_expired: "The passkey signature expired. Please sign again and resubmit."
      },
      requireSessionTitle: "Passkey session required",
      requireSessionDescription: "Complete the earlier quests to unlock token return.",
      prizeTitle: "Congratulations!",
      prizeDescription: "You've unlocked a surprise reward.",
      completeTitle: "Return complete!",
      completeDescription: "Your KAS tokens were returned successfully.",
      txHashLabel: "Transaction hash",
      amountSentLabel: "Amount",
      sendAnother: "Send again",
      balanceErrorTitle: "Unable to load balance",
      balanceErrorDescription: "Check your connection and try again.",
      balanceLabel: "Your balance",
      minimumLabel: "Minimum return",
      adminAddressLabel: "Destination",
      lastReturnLabel: "Last return",
      amountInputLabel: "Amount to return",
      amountHelp: "Enter up to 7 decimal places.",
      errorInsufficientBalance: "Amount exceeds your available balance.",
      errorBelowMinimum: "Amount must be at least the minimum return.",
      memoLabel: "Memo (optional)",
      memoPlaceholder: "Thanks for the quest!",
      errorInvalidAmount: "Enter a valid amount",
      submittingLabel: "Submitting…",
      sendButton: "Send tokens",
      submittingDescription: "Review the passkey prompt if requested.",
      historyTitle: "Recent returns",
      historyEmpty: "No return transactions yet.",
      status: {
        pending: "Pending",
        confirmed: "Confirmed",
        failed: "Failed"
      }
    },
    adminDistribute: {
      noWalletTitle: "Wallet address missing",
      noWalletDescription: "Go back to the scan screen and try again.",
      backToScan: "Back to scan",
      distributeTitle: "Distribute 30 KAS",
      distributeDescription: "Send rewards to participants after staff approval.",
      walletLabel: "Recipient",
      staffLabel: "Staff ID",
      errorPrefix: "Error",
      distributeButton: "Distribute 30 KAS",
      distributing: "Sending…",
      successMessage: "Distribution completed",
      nextParticipant: "Next participant",
      goToAdminHome: "Admin home",
      tabs: {
        faucet: "Faucet logs",
        return: "Return logs"
      },
      headings: {
        faucet: "Latest faucet logs",
        return: "Latest return logs"
      },
      refresh: "Refresh",
      fetchError: "Failed to fetch logs: {{message}}",
      loading: "Loading…",
      emptyFaucet: "No logs",
      emptyReturn: "No return history",
      txLabel: "tx",
      participantLabel: "participant",
      modeLabel: "Mode",
      ledgerLabel: "Ledger",
      rpcHashLabel: "Relay hash",
      errorCodeLabel: "Error code",
      rawResponseLabel: "Details",
      modes: {
        launchtube: "Launchtube",
        rpc: "RPC",
        cli: "CLI",
        mock: "Mock",
        unknown: "Unknown"
      }
    }
  }
} as const;

for (const [locale, additions] of Object.entries(tokenReturnResources)) {
  Object.assign((resources as Record<string, any>)[locale].translation, additions);
}

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: 'ja', // Default to Japanese
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });

export default i18n;
